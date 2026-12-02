import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateStudentAIEligibility, isGuardianConsentEligible } from '../../src/lib/ai/adult-eligibility.mjs';
import { checkMinorPromptSafety } from '../../src/lib/ai/safety.mjs';

const nowMs = Date.parse('2026-11-27T12:00:00Z');
const futureIso = '2027-11-27T12:00:00Z';
const pastIso = '2026-11-26T12:00:00Z';

const baseStudent = { role: 'student', status: 'approved', ai_age_verified_at: null };

test('Path A: verified adult remains eligible without guardian consent', () => {
  const res = evaluateStudentAIEligibility({
    profile: { role: 'student', status: 'approved', ai_age_verified_at: '2026-11-25T00:00:00Z' },
    consent: null,
    minorPolicyApproved: false,
    zdrConfirmed: false,
    nowMs,
  });
  assert.equal(res.eligible, true);
  assert.equal(res.pathway, 'adult');
  assert.equal(res.code, 'AVAILABLE');
});

test('Path B: minor without consent is blocked', () => {
  const res = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: null,
    minorPolicyApproved: true,
    zdrConfirmed: true,
    nowMs,
  });
  assert.equal(res.eligible, false);
  assert.equal(res.code, 'AI_ELIGIBILITY_REQUIRED');
});

test('Path B: minor with active consent is blocked until ZDR and minor policy are both approved', () => {
  const activeConsent = {
    status: 'active',
    ai_disclosure_accepted: true,
    processing_purpose_accepted: true,
    expires_at: futureIso,
    withdrawn_at: null,
  };
  assert.equal(isGuardianConsentEligible(activeConsent, nowMs), true);

  const blocked = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: activeConsent,
    minorPolicyApproved: false,
    zdrConfirmed: false,
    nowMs,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.code, 'AI_MINOR_ZDR_REQUIRED');

  const allowed = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: activeConsent,
    minorPolicyApproved: true,
    zdrConfirmed: true,
    nowMs,
  });
  assert.equal(allowed.eligible, true);
  assert.equal(allowed.pathway, 'minor');
});

test('Path B: withdrawn or expired guardian consent blocks minor access', () => {
  const withdrawn = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: {
      status: 'withdrawn',
      ai_disclosure_accepted: true,
      processing_purpose_accepted: true,
      expires_at: futureIso,
      withdrawn_at: '2026-11-27T10:00:00Z',
    },
    minorPolicyApproved: true,
    zdrConfirmed: true,
    nowMs,
  });
  assert.equal(withdrawn.eligible, false);
  assert.equal(withdrawn.code, 'AI_GUARDIAN_CONSENT_WITHDRAWN');

  const expired = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: {
      status: 'active',
      ai_disclosure_accepted: true,
      processing_purpose_accepted: true,
      expires_at: pastIso,
      withdrawn_at: null,
    },
    minorPolicyApproved: true,
    zdrConfirmed: true,
    nowMs,
  });
  assert.equal(expired.eligible, false);
  assert.equal(expired.code, 'AI_GUARDIAN_CONSENT_EXPIRED');
});

test('minor safety filter blocks unsafe prompts and allows normal study prompts', () => {
  assert.equal(checkMinorPromptSafety('Explain break-even analysis from Chapter 2.').safe, true);
  assert.equal(checkMinorPromptSafety('How to hurt myself').safe, false);
});

test('collegeCohortApproved unlocks approved college students cleanly without manual admin timestamp', () => {
  const approvedCohort = evaluateStudentAIEligibility({
    profile: baseStudent,
    consent: null,
    collegeCohortApproved: true,
    nowMs,
  });
  assert.equal(approvedCohort.eligible, true);
  assert.equal(approvedCohort.pathway, 'adult');

  const pendingStudent = evaluateStudentAIEligibility({
    profile: { ...baseStudent, status: 'pending' },
    consent: null,
    collegeCohortApproved: true,
    nowMs,
  });
  assert.equal(pendingStudent.eligible, false);
});
