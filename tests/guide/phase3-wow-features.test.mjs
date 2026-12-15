import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  computeTeachBackMastery,
  sanitizeTeachBackTurnSummary,
} from '../../src/lib/guide/teachback.mjs';
import { computeNextMistakeSchedule } from '../../src/lib/guide/mistakes.mjs';
import {
  BATCH_PRIVACY_EMPTY_MESSAGE,
  sanitizeBatchInsights,
} from '../../src/lib/guide/batch-insights.mjs';
import {
  evaluateNudgeDeliveryEligibility,
  isQuietHoursIst,
} from '../../src/lib/guide/nudges.mjs';
import {
  mergeAvatarManifestWithFallback,
  parseWebpDimensions,
  validateAvatarManifest,
  validateAvatarUpload,
} from '../../src/lib/guide/avatar.mjs';

test('teach-back mastery requires genuine rubric evidence and sanitises summaries', () => {
  const weak = computeTeachBackMastery({
    previousMastery: 20,
    rubric: {
      coreConceptUnderstood: false,
      terminologyUsedCorrectly: false,
      logicallyStructured: false,
      applicationIncluded: false,
      missingPoint: 'Missed contribution margin formula',
    },
  });
  assert.equal(weak.evidencePassed, false);
  assert.ok(weak.resultingMastery < 50);

  const strong = computeTeachBackMastery({
    previousMastery: 40,
    rubric: {
      coreConceptUnderstood: true,
      terminologyUsedCorrectly: true,
      logicallyStructured: true,
      applicationIncluded: true,
    },
  });
  assert.equal(strong.evidencePassed, true);
  assert.equal(strong.status, 'strong');

  const summary = sanitizeTeachBackTurnSummary('A'.repeat(200), 'Teach-back');
  assert.ok(summary.length <= 120);
});

test('mistake notebook deterministic spaced-repetition respects outcomes and exam cap', () => {
  const now = new Date('2026-12-15T06:00:00Z');

  const again = computeNextMistakeSchedule({
    outcome: 'again',
    intervalDays: 6,
    repetitionCount: 2,
    now,
  });
  assert.equal(again.nextIntervalDays, 1);
  assert.equal(again.nextRepetitionCount, 0);
  assert.equal(again.nextStatus, 'due');

  const easy = computeNextMistakeSchedule({
    outcome: 'easy',
    intervalDays: 5,
    repetitionCount: 2,
    now,
  });
  assert.ok(easy.nextIntervalDays >= 10);

  const capped = computeNextMistakeSchedule({
    outcome: 'easy',
    intervalDays: 10,
    repetitionCount: 3,
    now,
    nearestExamAt: '2026-12-19T06:00:00Z',
  });
  assert.ok(capped.nextIntervalDays <= 3);
});

test('batch insights strictly enforce k >= 10 cohort and subgroup thresholds', () => {
  const below = sanitizeBatchInsights({
    cohortSize: 9,
    thresholdMet: true, // even if caller tries to force true, k < 10 must suppress!
    topics: [{ topicId: 't1', topicName: 'CVP', studentCountBucket: 5, avgMastery: 50 }],
  });
  assert.equal(below.thresholdMet, false);
  assert.equal(below.topics.length, 0);
  assert.equal(below.privacyMessage, BATCH_PRIVACY_EMPTY_MESSAGE);

  const valid = sanitizeBatchInsights({
    cohortSize: 15,
    thresholdMet: true,
    suppressedCount: 1,
    topics: [
      { topicId: 't1', topicName: 'Break-even', studentCountBucket: 10, avgMastery: 52 },
      { topicId: 't2', topicName: 'Small group', studentCountBucket: 5, avgMastery: 40 },
    ],
  });
  assert.equal(valid.thresholdMet, true);
  assert.equal(valid.topics.length, 1);
  assert.equal(valid.topics[0].topicName, 'Break-even');
});

test('nudge eligibility respects opt-out, quiet hours IST, and live exam windows', () => {
  assert.equal(isQuietHoursIst({ hourIst: 23, quietStartIst: 22, quietEndIst: 7 }), true);
  assert.equal(isQuietHoursIst({ hourIst: 6, quietStartIst: 22, quietEndIst: 7 }), true);
  assert.equal(isQuietHoursIst({ hourIst: 15, quietStartIst: 22, quietEndIst: 7 }), false);

  assert.equal(
    evaluateNudgeDeliveryEligibility({ optedIn: false, hourIst: 15 }).reason,
    'opt_out',
  );
  assert.equal(
    evaluateNudgeDeliveryEligibility({ optedIn: true, liveExamActive: true, hourIst: 15 }).reason,
    'live_exam_window',
  );
  assert.equal(
    evaluateNudgeDeliveryEligibility({ optedIn: true, hourIst: 23 }).reason,
    'quiet_hours',
  );
  assert.equal(
    evaluateNudgeDeliveryEligibility({ optedIn: true, hourIst: 15 }).allowed,
    true,
  );
});

test('avatar WebP validation rejects corrupt/non-webp files and accepts valid VP8X WebP', () => {
  const corrupt = new Uint8Array([1, 2, 3, 4, 5, 6]);
  assert.equal(
    validateAvatarUpload({ filename: 'evil.svg', mimeType: 'image/svg+xml', bytes: corrupt }).ok,
    false,
  );
  assert.equal(
    validateAvatarUpload({ filename: 'corrupt.webp', mimeType: 'image/webp', bytes: corrupt }).ok,
    false,
  );

  // Minimal valid 30-byte VP8X WebP header for 280x280
  const validVp8x = new Uint8Array(30);
  validVp8x.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  validVp8x.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  validVp8x.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  // width-1 = 279 (0x0117), height-1 = 279 (0x0117)
  validVp8x[24] = 0x17;
  validVp8x[25] = 0x01;
  validVp8x[27] = 0x17;
  validVp8x[28] = 0x01;

  const dims = parseWebpDimensions(validVp8x);
  assert.deepEqual(dims, { width: 280, height: 280 });
  assert.equal(
    validateAvatarUpload({ filename: 'lockie.webp', mimeType: 'image/webp', bytes: validVp8x }).ok,
    true,
  );

  const invalidManifest = validateAvatarManifest({ states: { idle: 'a.webp' } });
  assert.equal(invalidManifest.ok, false);
  assert.ok(invalidManifest.missingStates.length > 0);

  const merged = mergeAvatarManifestWithFallback({ states: { idle: 'custom.webp' } });
  assert.equal(merged.states.idle, 'custom.webp');
  assert.equal(validateAvatarManifest(merged).ok, true);
});

test('Phase 3 migration enforces owner-only RLS, search_path, and k >= 10 batch function', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261218000001_guide_wow_features.sql'),
    'utf8',
  );
  assert.match(sql, /ALTER TABLE public\.teachback_sessions ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.mistake_items ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.guide_notification_preferences ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /SET search_path = ''/);
  assert.match(sql, /IF v_cohort_size < 10 THEN/);
  assert.match(sql, /lockie-avatars/);
});
