import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evaluateFeatureEntitlement } from '../../src/lib/guide/entitlements.mjs';
import { chapterChips, isFreeOnly, leavesChapter } from '../../src/lib/guide/trial-session.mjs';
import { freeSessions } from '../../src/lib/billing/plans.mjs';

const now = new Date('2027-01-02T10:00:00Z');
const later = '2027-02-02T10:00:00Z';
const gate = { feature_key: 'guide_session', tier: 'premium', enabled: true, daily_limit: null, free_trial_credits: 1, monthly_free_limit: 0 };
const check = (membership, trialUsed = 0, over = {}) =>
  evaluateFeatureEntitlement({ gate: { ...gate, ...over }, membership: { approved: true, ...membership }, dailyUsed: 0, trialUsed, monthlyFreeUsed: 0, now });

test('A student without LOCKD+ gets exactly one session', () => {
  const first = check({});
  assert.equal(first.allowed, true);
  assert.equal(isFreeOnly(first), true);
  const second = check({}, 1);
  assert.equal(second.allowed, false);
  assert.equal(isFreeOnly(second), true);
});

test('Members, the free launch and a free gate are never locked', () => {
  for (const member of [{ paidUntil: later }, { grantUntil: later }, { trial: { expiresAt: later } }]) {
    const access = check(member, 1);
    assert.equal(access.allowed, true);
    assert.equal(isFreeOnly(access), false);
  }
  assert.equal(isFreeOnly(check({}, 1, { tier: 'free' })), false);
  assert.equal(isFreeOnly(check({}, 0, { enabled: false })), false, 'a switched off feature is not a used free session');
});

test('Every way out of the chosen chapter is closed, and studying inside it is not', () => {
  for (const action of ['select_exam', 'full_prep', 'set_scope', 'plan_for_me', 'add_chapter', 'next_chapter_in_syllabus', 'switch_subject', 'new_session'])
    assert.equal(leavesChapter(action, {}, 'one'), true, action);
  assert.equal(leavesChapter('start_chapter', { chapterId: 'two' }, 'one'), true);
  assert.equal(leavesChapter('start_chapter', {}, 'one'), true);
  assert.equal(leavesChapter('start_chapter', { chapterId: 'one' }, 'one'), false);
  assert.equal(leavesChapter('select_topics', { chapterId: 'two' }, 'one'), true);
  for (const action of ['next_topic', 'next_bite', 'start_mastery_check', 'start_chapter_test', 'make_flashcards', 'ask_quick', 'done_for_today'])
    assert.equal(leavesChapter(action, {}, 'one'), false, action);
});

test('Buttons to other chapters go away, and the end of the chapter keeps a next step', () => {
  const chip = (action, variant = 'secondary') => ({ id: action, label: action, action, variant });
  assert.deepEqual(chapterChips([chip('next_bite', 'primary'), chip('add_chapter')], 'one').map((c) => c.action), ['next_bite']);
  const end = chapterChips([chip('start_chapter_test', 'primary'), chip('next_chapter_in_syllabus'), chip('add_chapter')], 'one');
  assert.deepEqual(end.map((c) => c.id), ['start_chapter_test', 'free-more']);
});

test('Every route that moves a session goes through the access check', () => {
  for (const name of ['action', 'respond', 'transition', 'resume', 'complete'])
    assert.match(readFileSync(new URL(`../../src/app/api/guide/session/[id]/${name}/route.ts`, import.meta.url), 'utf8'), /withSessionAccess\(ctx\.db, ctx\.profile\.id, id, /, name);
});

test('The plans page says what the gate says', () => {
  assert.equal(freeSessions(gate), '1 chapter');
  assert.equal(freeSessions({ ...gate, tier: 'free' }), 'Free');
  assert.equal(freeSessions({ ...gate, monthly_free_limit: 2 }), '2 chapters a month');
  assert.equal(freeSessions({ ...gate, free_trial_credits: 0 }), 'No');
});
