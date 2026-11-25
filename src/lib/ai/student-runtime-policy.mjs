const stagingSupabaseUrl = 'https://hlhjukqalaprooxxqqje.supabase.co';

export function isAIProviderAllowed({ provider, isStudent, openAIStudentPolicyApproved, geminiAppUseApproved }) {
  // Google’s terms apply to the API client, not only student routes. Keep all
  // Gemini calls paused until the use case is clarified; student Gemini remains
  // blocked even if an admin later approves Gemini for internal operations.
  if (provider === 'gemini') return !isStudent && geminiAppUseApproved === true;
  if (provider === 'openai') return !isStudent || openAIStudentPolicyApproved === true;
  return false;
}

// The synthetic-mode gate belongs to Gemini's isolated preview path. OpenAI
// requests have a separate staging, eligibility, approval, and quota gate.
export function usesSyntheticAIActivationGate(provider) {
  return provider !== 'openai';
}

export function isApprovedSourceModeEnabled({
  mode,
  eligibilityConfirmed,
  sourceModeApproved,
  publicSources,
  vercelEnv,
  supabaseUrl,
}) {
  return mode === 'approved-sources' &&
    eligibilityConfirmed === true &&
    sourceModeApproved === true &&
    typeof publicSources === 'string' && publicSources.trim().length > 0 &&
    vercelEnv === 'preview' &&
    supabaseUrl === stagingSupabaseUrl;
}
