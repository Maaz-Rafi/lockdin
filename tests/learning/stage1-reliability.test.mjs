import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evaluateFeatureEntitlement } from '../../src/lib/guide/entitlements.mjs';

test('Explain Document grants 1 monthly free use then blocks with friendly upgrade message', () => {
  const explainGate = {
    feature_key: 'explain_this',
    tier: 'premium',
    daily_limit: 25,
    free_trial_credits: 0,
    monthly_free_limit: 1,
    enabled: true,
  };
  const freeStudent = { approved: true, premium: false };

  const first = evaluateFeatureEntitlement({
    gate: explainGate,
    membership: freeStudent,
    monthlyFreeUsed: 0,
  });
  assert.equal(first.allowed, true);
  assert.equal(first.useMonthlyFree, true);
  assert.equal(first.monthlyFreeRemaining, 1);

  const exhausted = evaluateFeatureEntitlement({
    gate: explainGate,
    membership: freeStudent,
    monthlyFreeUsed: 1,
  });
  assert.equal(exhausted.allowed, false);
  assert.equal(exhausted.reason, 'monthly_free_exhausted');
  assert.equal(exhausted.requiresUpgrade, true);
  assert.match(exhausted.message, /1 free document explanation/);

  // Admin edits monthly_free_limit -> 2
  const boosted = evaluateFeatureEntitlement({
    gate: { ...explainGate, monthly_free_limit: 2 },
    membership: freeStudent,
    monthlyFreeUsed: 1,
  });
  assert.equal(boosted.allowed, true);
  assert.equal(boosted.monthlyFreeRemaining, 1);

  // Active Launch Pass remains unlocked
  const launchPass = evaluateFeatureEntitlement({
    gate: explainGate,
    membership: {
      approved: true,
      premium: true,
      trial: { expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    },
    monthlyFreeUsed: 1,
  });
  assert.equal(launchPass.allowed, true);
  assert.equal(launchPass.accessSource, 'launch_pass');
});

test('Stage 1 SQL migration protects group battle triggers, Realtime RLS, last_activity, and monthly quota', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261222000002_stage1_reliability_explain_and_rooms.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_last_activity/);
  assert.match(sql, /to_regprocedure\('realtime\.send\(jsonb,text,text,boolean\)'\)/);
  assert.match(sql, /SECURITY DEFINER[\s\S]*group_battle_receive/);
  assert.match(sql, /consume_feature_entitlement_v2[\s\S]*Asia\/Kolkata/);
  assert.match(sql, /refund_feature_entitlement/);
  assert.match(sql, /'full_doc_explain'/);
});

test('server.ts dashboardCatalog queries user_id cleanly and does not invent synthetic chapters', () => {
  const server = readFileSync(new URL('../../src/lib/learning/server.ts', import.meta.url), 'utf8');
  assert.match(server, /from\('student_last_activity'\)/);
  assert.equal(server.includes(".from('student_document_progress')\n        .select('resource_id, last_page, total_pages"), false);
  assert.equal(server.includes(".eq('student_id', context.profile.id)\n        .eq('status', 'active')"), false);
});
