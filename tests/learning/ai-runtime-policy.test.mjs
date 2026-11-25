import assert from 'node:assert/strict';
import test from 'node:test';
import { isAIProviderAllowed, isApprovedSourceModeEnabled, usesSyntheticAIActivationGate } from '../../src/lib/ai/student-runtime-policy.mjs';

test('Gemini is disabled for the app by default and cannot serve student traffic', () => {
  assert.equal(isAIProviderAllowed({ provider: 'gemini', isStudent: false, geminiAppUseApproved: false }), false);
  assert.equal(isAIProviderAllowed({ provider: 'gemini', isStudent: false, geminiAppUseApproved: true }), true);
  assert.equal(isAIProviderAllowed({ provider: 'gemini', isStudent: true, geminiAppUseApproved: true }), false);
});

test('OpenAI student traffic requires a separate provider and eligibility approval', () => {
  assert.equal(isAIProviderAllowed({ provider: 'openai', isStudent: true, openAIStudentPolicyApproved: false }), false);
  assert.equal(isAIProviderAllowed({ provider: 'openai', isStudent: true, openAIStudentPolicyApproved: true }), true);
  assert.equal(isAIProviderAllowed({ provider: 'openai', isStudent: false }), true);
  assert.equal(isAIProviderAllowed({ provider: 'unconfigured', isStudent: false }), false);
});

test('OpenAI uses its dedicated staging and approval gates while Gemini keeps the synthetic gate', () => {
  assert.equal(usesSyntheticAIActivationGate('openai'), false);
  assert.equal(usesSyntheticAIActivationGate('gemini'), true);
  assert.equal(usesSyntheticAIActivationGate('unconfigured'), true);
});

test('approved-source mode stays off without a separate approval flag', () => {
  assert.equal(isApprovedSourceModeEnabled({
    mode: 'approved-sources', eligibilityConfirmed: true, sourceModeApproved: false,
    publicSources: 'resource-a:version-1', vercelEnv: 'preview',
    supabaseUrl: 'https://hlhjukqalaprooxxqqje.supabase.co',
  }), false);
});

test('approved-source mode is restricted to the explicitly approved staging Preview', () => {
  const approved = {
    mode: 'approved-sources', eligibilityConfirmed: true, sourceModeApproved: true,
    publicSources: 'resource-a:version-1', vercelEnv: 'preview',
    supabaseUrl: 'https://hlhjukqalaprooxxqqje.supabase.co',
  };
  assert.equal(isApprovedSourceModeEnabled(approved), true);
  assert.equal(isApprovedSourceModeEnabled({ ...approved, vercelEnv: 'production' }), false);
  assert.equal(isApprovedSourceModeEnabled({ ...approved, supabaseUrl: 'https://cbspfkhtjigovxjhfrst.supabase.co' }), false);
  assert.equal(isApprovedSourceModeEnabled({ ...approved, publicSources: '  ' }), false);
  assert.equal(isApprovedSourceModeEnabled({ ...approved, eligibilityConfirmed: false }), false);
});
