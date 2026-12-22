import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { computeAllowanceProgressPct } from '../../src/lib/ai/allowance-scale.mjs';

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

test('a rupee amount per student is the only AI limit', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261227000001_one_ai_limit_per_student.sql', import.meta.url),
    'utf8',
  );
  const code = sql.replace(/^\s*--.*$/gm, '');
  assert.match(code, /user_limit:=coalesce\(adjustment\.spend_inr,\(policy->>'premiumInr'\)::numeric,15\)/);
  assert.doesNotMatch(code, /dailyInr|monthlyInr|GlobalInr|grantMonthlyInr|dailyAttempts|Rpm|Ordinary|Grades/);
  assert.match(code, /UPDATE public\.feature_gates SET daily_limit = NULL/);

  const adminRoute = readFileSync(new URL('../../src/app/api/admin/ai-management/route.ts', import.meta.url), 'utf8');
  assert.match(adminRoute, /premiumInr:number\(paid\.premiumInr,0,1000,false\)/);
});
