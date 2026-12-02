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

export const GEMINI_STUDENT_DAILY_LIMITS = {
  'gemini-4-hydrogen': 3,
  'gemini-3.8-flash': 6,
  'gemini-3.6-flash': 4,
  'gemini-3.5-flash-lite': 15,
};

export const HYBRID_TIER_CHAINS = {
  lite: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'],
  flash: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  frontier: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
};

const OPENAI_ONLY_TASKS = new Set([
  'rescue-grading',
  'study-advanced',
  'quiz',
  'quiz-hard',
  'battle',
  'battle-hard',
  'admin-questions',
]);

/**
 * @param {{ provider: string; isStudent: boolean; hybridGeminiApproved: boolean; hasGeminiKey: boolean }} input
 */
export function isHybridGeminiEnabled({
  provider,
  isStudent,
  hybridGeminiApproved,
  hasGeminiKey,
}) {
  return (
    provider === 'openai' &&
    isStudent === true &&
    hybridGeminiApproved === true &&
    hasGeminiKey === true
  );
}

/**
 * @param {{
 *   task: string;
 *   preferredTier?: string;
 *   usageByModel?: Record<string, number>;
 *   disabledModels?: readonly string[];
 * }} input
 * @returns {string[]}
 */
export function resolveStudentHybridChain({
  task,
  preferredTier = undefined,
  usageByModel = {},
  disabledModels = [],
}) {
  if (OPENAI_ONLY_TASKS.has(task) || preferredTier === 'openai') {
    return [];
  }
  const tier =
    preferredTier ||
    (task === 'source-guide' || task === 'flashcards'
      ? 'lite'
      : task === 'study-pack'
        ? 'frontier'
        : 'flash');
  const candidates = HYBRID_TIER_CHAINS[tier] ?? HYBRID_TIER_CHAINS.flash;
  return candidates.filter((model) => {
    if (disabledModels.includes(model)) return false;
    const cap = GEMINI_STUDENT_DAILY_LIMITS[model] ?? 0;
    const used = Number(usageByModel[model] ?? 0);
    return used < cap;
  });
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
