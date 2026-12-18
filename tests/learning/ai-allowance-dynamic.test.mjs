import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { computeAllowanceProgressPct, scaleRequestTarget } from '../../src/lib/ai/allowance-scale.mjs';

test('dynamic request targets scale proportionally from ₹45 baseline to ₹15 default and custom overrides', () => {
  assert.equal(scaleRequestTarget(1000, 15), 333);
  assert.equal(scaleRequestTarget(10000, 15), 3333);
  assert.equal(scaleRequestTarget(1000, 30), 667);
  assert.equal(scaleRequestTarget(1000, 45), 1000);
  assert.equal(scaleRequestTarget(1000, 0), 0);
});

test('allowance progress percentage clamps cleanly without exposing rupee figures', () => {
  assert.equal(computeAllowanceProgressPct(0, 15), 0);
  assert.equal(computeAllowanceProgressPct(7.5, 15), 50);
  assert.equal(computeAllowanceProgressPct(25, 15), 100);
  assert.equal(computeAllowanceProgressPct(0, 0), 0);
  assert.equal(computeAllowanceProgressPct(1, 0), 100);

  const aiUsageRoute = readFileSync(new URL('../../src/app/api/student/ai-usage/route.ts', import.meta.url), 'utf8');
  assert.equal(/allowanceUsedPct/.test(aiUsageRoute), true);
  assert.equal(/return json\(\{[^}]*spentInr/s.test(aiUsageRoute), false);
});

test('migration sets default per-student AI cap to 15 INR and dynamic targets in SQL', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261222000001_ai_15_inr_and_dynamic_targets.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /'premiumInr',\s*15/);
  assert.match(sql, /'trialInr',\s*15/);
  assert.match(sql, /effective_spend_cap_inr\)\s*\/\s*45\.0/);
  assert.equal(/least\(\(policy->>'monthlyInr'\)::numeric,\s*45\)/.test(sql), false);
});
