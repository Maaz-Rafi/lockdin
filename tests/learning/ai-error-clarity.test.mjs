import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isAdultAIEligible } from '../../src/lib/ai/adult-eligibility.mjs';
import { isAIProviderAllowed } from '../../src/lib/ai/student-runtime-policy.mjs';

test('student AI policy blocks gemini unconditionally and requires OpenAI student policy approval for openai', () => {
  assert.equal(isAIProviderAllowed({
    provider: 'gemini',
    isStudent: true,
    openAIStudentPolicyApproved: true,
    geminiAppUseApproved: true,
  }), false);

  assert.equal(isAIProviderAllowed({
    provider: 'openai',
    isStudent: true,
    openAIStudentPolicyApproved: false,
    geminiAppUseApproved: false,
  }), false);

  assert.equal(isAIProviderAllowed({
    provider: 'openai',
    isStudent: true,
    openAIStudentPolicyApproved: true,
    geminiAppUseApproved: false,
  }), true);
});

test('adult eligibility gate requires approved student status and valid ai_age_verified_at timestamp', () => {
  assert.equal(isAdultAIEligible({ role: 'student', status: 'approved', ai_age_verified_at: null }), false);
  assert.equal(isAdultAIEligible({ role: 'student', status: 'pending', ai_age_verified_at: '2026-11-26T00:00:00Z' }), false);
  assert.equal(isAdultAIEligible({ role: 'student', status: 'approved', ai_age_verified_at: '2026-11-26T00:00:00Z' }), true);
});

test('Battle Arena preserves AI policy and adult-eligibility errors instead of masking them', () => {
  const battlesSource = readFileSync('src/lib/learning/battles.ts', 'utf8');
  assert.match(battlesSource, /preservedCodes\s*=\s*\['AI_DISABLED',\s*'AI_NOT_CONFIGURED',\s*'AI_ADULT_ELIGIBILITY_UNAVAILABLE',\s*'AI_ADULT_VERIFICATION_REQUIRED'\]/);
});
