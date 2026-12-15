import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { resolveStudentMode } from '../../src/lib/guide/mode.mjs';
import {
  LOCKIE_CANONICAL_STATES,
  LOCKIE_DEFAULT_MANIFEST,
  resolveLockieAsset,
  resolveLockieMotion,
} from '../../src/lib/guide/lockie.mjs';
import { evaluateFeatureEntitlement } from '../../src/lib/guide/entitlements.mjs';
import {
  buildRoadmapPlan,
  computeExamReadiness,
  orderTopicsForStudy,
  replanRoadmap,
} from '../../src/lib/guide/planner.mjs';
import {
  evaluateAssistantQuestionGuard,
  evaluateUpgradeNudgeEligibility,
  sanitizeLockieText,
} from '../../src/lib/guide/persona.mjs';

test('mode resolution respects global switch, manual override, and rollout date', () => {
  const settingsOn = { enabled: true, rollout_at: '2026-12-16T00:00:00Z' };
  const settingsOff = { enabled: false, rollout_at: '2026-12-16T00:00:00Z' };

  assert.equal(
    resolveStudentMode({ profile: { preferred_mode: 'guide', created_at: '2026-11-01T00:00:00Z' }, guideSettings: settingsOff }).mode,
    'classic',
  );
  assert.equal(
    resolveStudentMode({ profile: { preferred_mode: null, created_at: '2026-11-20T00:00:00Z' }, guideSettings: settingsOn }).mode,
    'classic',
  );
  assert.equal(
    resolveStudentMode({ profile: { preferred_mode: null, created_at: '2026-12-20T00:00:00Z' }, guideSettings: settingsOn }).mode,
    'guide',
  );
  assert.equal(
    resolveStudentMode({ profile: { preferred_mode: 'guide', created_at: '2026-11-20T00:00:00Z' }, guideSettings: settingsOn }).mode,
    'guide',
  );
  assert.equal(
    resolveStudentMode({ profile: { preferred_mode: 'classic', created_at: '2026-12-20T00:00:00Z' }, guideSettings: settingsOn }).mode,
    'classic',
  );
});

test('Lockie manifest maps every canonical state, never upscales past native width, and honors reduced motion', () => {
  const manifest = JSON.parse(readFileSync('public/lockie/manifest.json', 'utf8'));
  for (const state of LOCKIE_CANONICAL_STATES) {
    const resolved = resolveLockieAsset(state, manifest, 999);
    assert.ok(resolved.fileName, `Missing file for ${state}`);
    assert.ok(existsSync(`public/lockie/${resolved.fileName}`), `Missing asset public/lockie/${resolved.fileName}`);
    assert.ok(resolved.width <= resolved.nativeWidth, `Upscaled ${state}: ${resolved.width} > ${resolved.nativeWidth}`);
  }
  assert.equal(resolveLockieAsset('logo', LOCKIE_DEFAULT_MANIFEST, 500).width, 311);
  assert.equal(resolveLockieAsset('unknown_state', manifest, 160).state, 'idle');

  const reduced = resolveLockieMotion({ prefersReducedMotion: true, motionIntensity: 'full', isVisible: true });
  assert.equal(reduced.allowAmbientLoop, false);
  assert.equal(reduced.allowParticles, false);
  assert.equal(reduced.allowTilt, false);

  const hidden = resolveLockieMotion({ prefersReducedMotion: false, motionIntensity: 'full', isVisible: false });
  assert.equal(hidden.allowAmbientLoop, false);
});

test('entitlement evaluation handles free, premium, active/expired Launch Pass, trial credits, and AI pause', () => {
  const chatGate = { feature_key: 'guide_chat', tier: 'premium', daily_limit: 25, free_trial_credits: 3, enabled: true };
  const launchGate = { feature_key: 'guide_launch_only', tier: 'launch_pass', daily_limit: 5, free_trial_credits: 0, enabled: true };
  const now = new Date('2026-12-16T10:00:00Z');

  // Free student gets free trial credit while < 3 used
  const trialRes = evaluateFeatureEntitlement({ gate: chatGate, membership: { approved: true, premium: false }, trialUsed: 1, dailyUsed: 0, now });
  assert.equal(trialRes.allowed, true);
  assert.equal(trialRes.useTrialCredit, true);

  // Free student blocked once trial credits exhausted
  const blockedRes = evaluateFeatureEntitlement({ gate: chatGate, membership: { approved: true, premium: false }, trialUsed: 3, dailyUsed: 0, now });
  assert.equal(blockedRes.allowed, false);
  assert.equal(blockedRes.reason, 'upgrade_required');

  // Active Launch Pass unlocks both premium & launch_pass gates dynamically (never hard-coded)
  const activeLaunch = { approved: true, premium: true, trial: { expiresAt: '2027-01-01T18:29:59Z' } };
  const launchAllowed = evaluateFeatureEntitlement({ gate: chatGate, membership: activeLaunch, trialUsed: 3, dailyUsed: 2, now });
  assert.equal(launchAllowed.allowed, true);
  assert.equal(launchAllowed.useTrialCredit, false);
  assert.equal(launchAllowed.accessSource, 'launch_pass');

  // Expired Launch Pass no longer unlocks premium or launch_pass gates
  const expiredLaunch = { approved: true, premium: false, trial: { expiresAt: '2026-12-10T00:00:00Z' } };
  assert.equal(evaluateFeatureEntitlement({ gate: launchGate, membership: expiredLaunch, now }).allowed, false);

  // AI pause blocks guide_chat regardless of membership
  const paused = evaluateFeatureEntitlement({ gate: chatGate, membership: activeLaunch, aiPaused: true, now });
  assert.equal(paused.allowed, false);
  assert.equal(paused.reason, 'ai_paused');
});

test('deterministic planner orders prerequisites, enforces healthy cap, preserves completed work, and replans idempotently', () => {
  const topics = [
    { id: 't2', name: 'Multiple Regression', status: 'published', importance: 5, exam_weightage: 20, admin_pin: false, sort_order: 2 },
    { id: 't1', name: 'Simple Linear Regression', status: 'published', importance: 4, exam_weightage: 15, admin_pin: true, sort_order: 1 },
    { id: 't3', name: 'Draft Topic Should Hide', status: 'draft', importance: 5, exam_weightage: 50, admin_pin: true, sort_order: 0 },
  ];
  const prerequisites = [{ topic_id: 't2', prerequisite_topic_id: 't1' }];
  const ordered = orderTopicsForStudy(topics, prerequisites);
  assert.deepEqual(ordered.map((t) => t.id), ['t1', 't2']); // t1 before t2, draft hidden

  const plan = buildRoadmapPlan({
    subjectId: 'sub-1',
    topics,
    prerequisites,
    examEvent: { id: 'ex-1', start_date: '2026-12-26' },
    now: new Date('2026-12-16T06:00:00Z'),
  });
  assert.ok(plan.items.length >= 3);
  assert.ok(plan.bufferDays >= 1);
  // Healthy daily load never exceeds 210 + single block slack
  const minutesByDay = new Map();
  for (const item of plan.items) {
    minutesByDay.set(item.scheduled_date, (minutesByDay.get(item.scheduled_date) ?? 0) + item.estimated_minutes);
  }
  for (const total of minutesByDay.values()) {
    assert.ok(total <= 245, `Daily study load too heavy: ${total} mins`);
  }

  // Idempotent replan check when up to date
  const noop = replanRoadmap({
    existingPlan: { subject_id: 'sub-1', version: 1, available_hours_per_day: 2 },
    existingItems: plan.items,
    topics,
    prerequisites,
    examEvent: { id: 'ex-1', start_date: '2026-12-26' },
    now: new Date('2026-12-16T06:00:00Z'),
  });
  assert.equal(noop.changed, false);

  // Missed work triggers replan while preserving completed items
  const withMissed = plan.items.map((item, idx) =>
    idx === 0 ? { ...item, status: 'completed' } : { ...item, scheduled_date: '2026-12-14' },
  );
  const replanned = replanRoadmap({
    existingPlan: { subject_id: 'sub-1', version: 1, available_hours_per_day: 2 },
    existingItems: withMissed,
    topics,
    prerequisites,
    completedTopicIds: new Set(['t1']),
    now: new Date('2026-12-16T06:00:00Z'),
  });
  assert.equal(replanned.changed, true);
  assert.equal(replanned.reason, 'missed_scheduled_work');
  assert.equal(replanned.version, 2);

  const readiness = computeExamReadiness(topics, new Map([['t1', { mastery_score: 85, last_assessed_at: '2026-12-15T10:00:00Z' }]]));
  assert.equal(readiness.strongCount, 1);
  assert.equal(readiness.focusTopicId, 't2');
});

test('persona question limit, duplicate suppression, banned phrases, and upgrade nudge caps hold', () => {
  const cap = evaluateAssistantQuestionGuard({ questionsAskedCount: 2, candidateQuestion: 'What do you want to study?' });
  assert.equal(cap.allowed, false);
  assert.equal(cap.suppressedReason, 'first_session_question_cap');

  const first = evaluateAssistantQuestionGuard({ questionsAskedCount: 0, candidateQuestion: 'Want a quick checkpoint?' });
  assert.equal(first.allowed, true);
  const dup = evaluateAssistantQuestionGuard({
    questionsAskedCount: 1,
    lastAskedHash: first.questionHash,
    candidateQuestion: 'Want a quick checkpoint?!',
  });
  assert.equal(dup.allowed, false);
  assert.equal(dup.suppressedReason, 'duplicate_question');

  const alreadySem = evaluateAssistantQuestionGuard({
    questionsAskedCount: 0,
    candidateQuestion: 'Which semester are you in?',
    knownContextFields: { hasSemester: true },
  });
  assert.equal(alreadySem.allowed, false);

  assert.equal(sanitizeLockieText('You should pull an all-nighter tonight.', ['pull an all-nighter']), 'You should tonight.');

  const now = new Date('2026-12-16T12:00:00Z');
  const dismissed = evaluateUpgradeNudgeEligibility({
    events: [{ session_key: 's1', feature_key: 'guide_chat', event_type: 'dismissed', created_at: '2026-12-16T11:00:00Z' }],
    sessionKey: 's2',
    featureKey: 'guide_chat',
    now,
  });
  assert.equal(dismissed.allowed, false);

  const sessionCap = evaluateUpgradeNudgeEligibility({
    events: [
      { session_key: 's1', feature_key: 'guide_chat', event_type: 'shown', created_at: '2026-12-16T11:00:00Z' },
      { session_key: 's1', feature_key: 'guide_mindmap_export', event_type: 'shown', created_at: '2026-12-16T11:30:00Z' },
    ],
    sessionKey: 's1',
    featureKey: 'guide_roadmap',
    now,
  });
  assert.equal(sessionCap.allowed, false);
  assert.equal(sessionCap.reason, 'session_cap_reached');
});
