import { createHash } from 'node:crypto';

const BOILERPLATE_HINT_PATTERNS = [
  /^focus on the core rule\b/i,
  /^check the cited slide carefully\b/i,
  /^review your notes\b/i,
  /^think carefully about the concept\b/i,
];

export function fingerprintQuestion(prompt: string): string {
  const normalized = String(prompt || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
  return createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

export function isBoilerplateHint(hint: string): boolean {
  const clean = String(hint || '').trim();
  if (clean.length < 12) return true;
  return BOILERPLATE_HINT_PATTERNS.some((re) => re.test(clean));
}

export function validateQuestionScopeAndHints(params: {
  expectedChapterId: string | null;
  questionChapterId: string | null;
  hintLadder: string[];
}): { ok: boolean; reason?: string } {
  if (
    params.expectedChapterId &&
    params.questionChapterId &&
    params.expectedChapterId !== params.questionChapterId
  ) {
    return {
      ok: false,
      reason: `Question chapter_id (${params.questionChapterId}) does not match session chapter_id (${params.expectedChapterId}).`,
    };
  }
  const badHint = (params.hintLadder ?? []).find((h) => isBoilerplateHint(h));
  if (badHint) {
    return { ok: false, reason: `Boilerplate or too-short hint rejected: "${badHint}"` };
  }
  return { ok: true };
}
