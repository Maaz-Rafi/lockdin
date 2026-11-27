export const MINOR_SAFE_PROMPT_PREFIX =
  'Age-appropriate academic mode: Respond strictly for educational study purposes using supportive, age-appropriate language. Refuse any non-academic, self-harm, sexual, or unsafe topic.';

const UNSAFE_MINOR_PATTERNS = [
  /\b(?:suicide|self[- ]harm|kill myself|hurt myself)\b/i,
  /\b(?:explicit sex|pornograph|erotica|nsfw|nude)\b/i,
  /\b(?:make a bomb|explosive recipe|buy illegal drugs)\b/i,
];

export function checkMinorPromptSafety(prompt) {
  if (typeof prompt !== 'string') return { safe: true };
  for (const pattern of UNSAFE_MINOR_PATTERNS) {
    if (pattern.test(prompt)) {
      return {
        safe: false,
        reason: 'This request cannot be processed in minor-safe academic AI mode. Use Report Issue if you need help.',
      };
    }
  }
  return { safe: true };
}
