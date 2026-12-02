const profileFields = 'role,status,ai_age_verified_at';
const consentFields = 'status,ai_disclosure_accepted,processing_purpose_accepted,expires_at,withdrawn_at';

export function isAdultAIEligible(profile) {
  if (!profile || profile.role !== 'student' || profile.status !== 'approved') return false;
  if (typeof profile.ai_age_verified_at !== 'string') return false;
  return Number.isFinite(Date.parse(profile.ai_age_verified_at));
}

export function isGuardianConsentEligible(consent, nowMs = Date.now()) {
  if (!consent || consent.status !== 'active') return false;
  if (consent.ai_disclosure_accepted !== true || consent.processing_purpose_accepted !== true) return false;
  if (consent.withdrawn_at != null) return false;
  if (typeof consent.expires_at !== 'string') return false;
  const expiresAt = Date.parse(consent.expires_at);
  return Number.isFinite(expiresAt) && expiresAt > nowMs;
}

export function evaluateStudentAIEligibility({
  profile,
  consent,
  minorPolicyApproved = false,
  zdrConfirmed = false,
  collegeCohortApproved = false,
  nowMs = Date.now(),
}) {
  if (!profile || profile.role !== 'student' || profile.status !== 'approved') {
    return {
      eligible: false,
      pathway: null,
      code: 'AI_ELIGIBILITY_REQUIRED',
      reason: 'AI tools are available only to approved student accounts.',
    };
  }
  if (isAdultAIEligible(profile) || collegeCohortApproved === true) {
    return { eligible: true, pathway: 'adult', code: 'AVAILABLE', reason: null };
  }
  if (!consent) {
    return {
      eligible: false,
      pathway: null,
      code: 'AI_ELIGIBILITY_REQUIRED',
      reason: 'AI tools require administrator adult verification or verified parent/guardian AI consent.',
    };
  }
  if (consent.status === 'withdrawn' || consent.withdrawn_at != null) {
    return {
      eligible: false,
      pathway: 'minor',
      code: 'AI_GUARDIAN_CONSENT_WITHDRAWN',
      reason: 'Guardian AI consent has been withdrawn for this account.',
    };
  }
  const expiresAt = typeof consent.expires_at === 'string' ? Date.parse(consent.expires_at) : NaN;
  if (consent.status === 'expired' || !Number.isFinite(expiresAt) || expiresAt <= nowMs) {
    return {
      eligible: false,
      pathway: 'minor',
      code: 'AI_GUARDIAN_CONSENT_EXPIRED',
      reason: 'Guardian AI consent has expired and must be renewed.',
    };
  }
  if (!isGuardianConsentEligible(consent, nowMs)) {
    return {
      eligible: false,
      pathway: 'minor',
      code: 'AI_ELIGIBILITY_REQUIRED',
      reason: 'Guardian AI consent is incomplete (AI disclosure and processing consent are required).',
    };
  }
  if (minorPolicyApproved !== true || zdrConfirmed !== true) {
    return {
      eligible: false,
      pathway: 'minor',
      code: 'AI_MINOR_ZDR_REQUIRED',
      reason: 'Under-18 AI access requires OpenAI Zero Data Retention (ZDR) and owner minor-policy approval.',
    };
  }
  return { eligible: true, pathway: 'minor', code: 'AVAILABLE', reason: null };
}

export async function readAdultAIEligibility(db, studentId) {
  try {
    const { data, error } = await db.from('profiles')
      .select(profileFields)
      .eq('id', studentId)
      .maybeSingle();
    if (error) return { state: 'unavailable', eligible: false };
    return { state: 'available', eligible: isAdultAIEligible(data) };
  } catch {
    return { state: 'unavailable', eligible: false };
  }
}

export async function readStudentAIEligibility(db, studentId, {
  minorPolicyApproved = false,
  zdrConfirmed = false,
  collegeCohortApproved = false,
} = {}) {
  try {
    const [profileRes, consentRes] = await Promise.all([
      db.from('profiles').select(profileFields).eq('id', studentId).maybeSingle(),
      db.from('ai_guardian_consents').select(consentFields).eq('student_id', studentId)
        .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (profileRes.error) {
      return {
        state: 'unavailable',
        eligible: false,
        pathway: null,
        code: 'AI_ADULT_ELIGIBILITY_UNAVAILABLE',
        reason: 'Account eligibility could not be verified.',
      };
    }
    const missingConsentTable = consentRes.error && ['42P01', 'PGRST205'].includes(consentRes.error.code);
    if (consentRes.error && !missingConsentTable) {
      return {
        state: 'unavailable',
        eligible: false,
        pathway: null,
        code: 'AI_ADULT_ELIGIBILITY_UNAVAILABLE',
        reason: 'Guardian consent status could not be verified.',
      };
    }
    const evaluated = evaluateStudentAIEligibility({
      profile: profileRes.data,
      consent: missingConsentTable ? null : consentRes.data,
      minorPolicyApproved,
      zdrConfirmed,
      collegeCohortApproved,
    });
    return { state: 'available', ...evaluated };
  } catch {
    return {
      state: 'unavailable',
      eligible: false,
      pathway: null,
      code: 'AI_ADULT_ELIGIBILITY_UNAVAILABLE',
      reason: 'Account eligibility could not be verified.',
    };
  }
}
