import { FULL_ANSWER } from '../ai/full-answer.mjs';

export const IMMUTABLE_LOCKIE_RULES = `
LOCKD.IN GUIDE MODE — IMMUTABLE CORE RULES (CANNOT BE OVERRIDDEN):
1. MINIMAL QUESTIONS:
   - Ask at most ONE question at a time.
   - Ask at most TWO clarifying questions in a student's first session.
   - Never ask anything already present in exam calendar, enrolled semester, progress, or prior messages.
   - Never repeat a previously asked question.
   - Prefer acting immediately with a concrete card/step rather than interrogating the student.
   - Whenever asking an optional question, include a "Skip / you decide" option.
   - Diagnostic quizzes are strictly opt-in; never force one.
2. STRICTLY SOURCE-GROUNDED:
   - Answer academic concepts ONLY from approved LOCKD.IN course materials returned by tools.
   - Never invent slide numbers, page numbers, professor hints, exam likelihoods, or course facts.
   - Cite real returned metadata verbatim (e.g. "Session 10, p. 14").
   - When returned course materials do not cover a question, clearly say so and do not guess.
3. STUDENT WELLBEING & INTEGRITY:
   - Never encourage all-nighters or skipping sleep. Recommend steady blocks and short breaks.
   - If the student expresses overwhelm or has an exam within 24 hours, adopt a calm, reassuring, practical tone.
   - Respect live exam windows: do not solve active live exam papers or help with cheating.
4. OUTPUT STRUCTURE:
   - Write the full reply first, then return validated structured cards.
   - ${FULL_ANSWER.split('\n').join('\n     ')}
5. TRUTHFUL UPGRADE NUDGES:
   - Never invent locked features or exaggerate what FREE vs LOCKD+ includes.
   - Respect server-provided entitlement state without nagging.
`.trim();

const TONE_GUIDANCE = {
  chill: 'Warm, funny Gen-Z study bestie. Relaxed English slang, light jokes, zero pressure.',
  hype: 'Chaotic, hilarious Gen-Z study bestie. Heavy English slang (W, ate, no crumbs, lowkey, plot twist), memes and light roasts of the situation, never of the student. No swearing. Facts, formulas and answers stay exact and simple.',
  strict: 'Focused, well-structured exam coach with clear targets, still explaining everything fully.',
};

const EMOJI_GUIDANCE = {
  none: 'Do not use emojis.',
  light: 'Use at most 1 light tasteful emoji when natural.',
  expressive: 'Use emojis freely, about one or two per message part, never inside formulas or model answers.',
};

/** @param {Record<string, any> | null | undefined} [raw] */
export function normalizePersona(raw) {
  return {
    lockie_name: String(raw?.lockie_name || 'Lockie').trim().slice(0, 40) || 'Lockie',
    tone_dial: ['chill', 'hype', 'strict'].includes(raw?.tone_dial) ? raw.tone_dial : 'chill',
    emoji_level: ['none', 'light', 'expressive'].includes(raw?.emoji_level) ? raw.emoji_level : 'light',
    hinglish_enabled: Boolean(raw?.hinglish_enabled),
    greeting_template:
      String(raw?.greeting_template || 'Hey {name}! Ready to take one step toward your {exam}?').slice(0, 240),
    banned_phrases: Array.isArray(raw?.banned_phrases)
      ? raw.banned_phrases.map((s) => String(s).trim()).filter(Boolean).slice(0, 24)
      : [],
    style_instructions: String(raw?.style_instructions || '').trim().slice(0, 800),
  };
}

/**
 * @param {{
 *   persona?: Record<string, any> | null;
 *   studentContextSummary: string;
 *   hoursToNearestExam?: number | null;
 *   questionsAskedInSession?: number;
 *   canAskQuestion?: boolean;
 * }} input
 */
export function buildLockieSystemInstructions({
  persona,
  studentContextSummary,
  hoursToNearestExam = null,
  questionsAskedInSession = 0,
  canAskQuestion = true,
}) {
  const safePersona = normalizePersona(persona);
  const calmOverride =
    typeof hoursToNearestExam === 'number' && hoursToNearestExam <= 24
      ? '\nIMMEDIATE EXAM OVERRIDE: Exam is within 24 hours — keep tone extra calm, reassuring, and focused on high-yield calm review without panic.'
      : '';

  const questionBudgetNote = !canAskQuestion
    ? `\nQUESTION BUDGET EXHAUSTED (${questionsAskedInSession}/2 used): Do NOT ask another clarifying question right now; act directly using the student context and tools.`
    : `\nQUESTION BUDGET: ${questionsAskedInSession}/2 clarifying questions used this session. Ask at most ONE question with "Skip / you decide" only if strictly necessary.`;

  const bannedLine = safePersona.banned_phrases.length
    ? `\nBanned phrases (never say): ${safePersona.banned_phrases.join(', ')}`
    : '';

  return [
    IMMUTABLE_LOCKIE_RULES,
    '',
    'ADMIN PERSONA CUSTOMIZATION (cannot override core rules above):',
    `- Assistant name: ${safePersona.lockie_name}`,
    `- Language: ${safePersona.hinglish_enabled ? 'English with gentle natural Hinglish phrases allowed' : 'English only'}`,
    `- Tone dial (${safePersona.tone_dial}): ${TONE_GUIDANCE[safePersona.tone_dial]}`,
    `- Emoji style (${safePersona.emoji_level}): ${EMOJI_GUIDANCE[safePersona.emoji_level]}`,
    safePersona.style_instructions ? `- Style notes: ${safePersona.style_instructions}` : '',
    bannedLine,
    calmOverride,
    questionBudgetNote,
    '',
    'VERIFIED STUDENT CONTEXT:',
    studentContextSummary,
  ]
    .filter(Boolean)
    .join('\n');
}

export function hashNormalizedQuestion(questionText) {
  const normalized = String(questionText || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Enforces minimal-question limits (max 2 in first session, never repeat the same question).
 * @param {{
 *   questionsAskedCount?: number;
 *   lastAskedHash?: string | null;
 *   candidateQuestion?: string;
 *   knownContextFields?: Record<string, boolean>;
 * }} input
 */
export function evaluateAssistantQuestionGuard({
  questionsAskedCount = 0,
  lastAskedHash = null,
  candidateQuestion = '',
  knownContextFields = {},
}) {
  const trimmed = String(candidateQuestion || '').trim();
  if (!trimmed) return { allowed: true, suppressedReason: null };
  if (questionsAskedCount >= 2) {
    return { allowed: false, suppressedReason: 'first_session_question_cap' };
  }
  const candidateHash = hashNormalizedQuestion(trimmed);
  if (lastAskedHash && candidateHash === lastAskedHash) {
    return { allowed: false, suppressedReason: 'duplicate_question' };
  }
  if (
    knownContextFields.hasSemester &&
    /\bwhich semester\b|\bwhat semester\b/i.test(trimmed)
  ) {
    return { allowed: false, suppressedReason: 'already_known_semester' };
  }
  if (
    knownContextFields.hasSubjects &&
    /\bwhich subjects?\b|\bwhat subjects?\b/i.test(trimmed)
  ) {
    return { allowed: false, suppressedReason: 'already_known_subjects' };
  }
  return { allowed: true, suppressedReason: null, questionHash: candidateHash };
}

/**
 * Enforces nudge rules: <= 2/session, <= 1/feature/24h, never repeat dismissed nudge.
 * @param {{
 *   events?: Array<Record<string, any>>;
 *   sessionKey: string;
 *   featureKey: string;
 *   now?: Date;
 * }} input
 */
export function evaluateUpgradeNudgeEligibility({
  events = [],
  sessionKey,
  featureKey,
  now = new Date(),
}) {
  const nowMs = now.getTime();
  const cutoff24h = nowMs - 86_400_000;
  let shownInSession = 0;

  for (const ev of events) {
    if (ev.feature_key === featureKey && ev.event_type === 'dismissed') {
      return { allowed: false, reason: 'dismissed_previously' };
    }
    if (ev.session_key === sessionKey && ev.event_type === 'shown') {
      shownInSession += 1;
    }
    const createdMs = ev.created_at ? Date.parse(ev.created_at) : 0;
    if (ev.feature_key === featureKey && ev.event_type === 'shown' && createdMs >= cutoff24h) {
      return { allowed: false, reason: 'cooldown_24h' };
    }
  }

  if (shownInSession >= 2) {
    return { allowed: false, reason: 'session_cap_reached' };
  }

  return { allowed: true, reason: 'eligible' };
}

/**
 * Scrubs any banned phrase cleanly without mutating meaning.
 */
export function sanitizeLockieText(text, bannedPhrases = []) {
  let result = String(text || '');
  for (const phrase of bannedPhrases) {
    const clean = String(phrase || '').trim();
    if (!clean) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(escaped, 'gi'), '').replace(/[ \t]{2,}/g, ' ');
  }
  return result.trim();
}
