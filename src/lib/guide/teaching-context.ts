export interface TeachingContext {
  userId: string;
  sessionId: string;
  subjectId: string;
  chapterId: string | null;
  topicId: string | null;
  topicTitle: string;
  chapterTitle: string | null;
  subjectName: string;
}

export class TeachingContextError extends Error {
  code: string;
  constructor(message: string, code = 'INVALID_TEACHING_CONTEXT') {
    super(message);
    this.name = 'TeachingContextError';
    this.code = code;
  }
}

export function assertValidTeachingContext(ctx: TeachingContext): TeachingContext {
  if (!ctx.userId || !ctx.sessionId || !ctx.subjectId) {
    throw new TeachingContextError('Missing user, session, or subject scope for teaching step.');
  }
  const cleanTopic = ctx.topicTitle.trim();
  const cleanSubject = ctx.subjectName.trim();
  if (!cleanTopic || cleanTopic.toLowerCase() === cleanSubject.toLowerCase()) {
    if (ctx.chapterTitle && ctx.chapterTitle.trim().length > 0) {
      return { ...ctx, topicTitle: ctx.chapterTitle.trim() };
    }
  }
  return ctx;
}

export function formatTeachingActivitySummary(ctx: {
  subjectName: string;
  chapterTitle?: string | null;
  topicTitle: string;
}): string {
  const subj = ctx.subjectName.trim();
  const chap = (ctx.chapterTitle || '').trim();
  const topic = ctx.topicTitle.trim();
  if (chap && topic && chap.toLowerCase() !== topic.toLowerCase()) {
    return `${subj}: ${chap} — ${topic}`.slice(0, 120);
  }
  if (chap) {
    return `${subj}: ${chap}`.slice(0, 120);
  }
  return `${subj}: ${topic || 'Concept session'}`.slice(0, 120);
}

/**
 * Versioned conservative INR estimate per 1K tokens when provider invoice cost isn't directly returned.
 * Never shown to students — used for Admin spend monitoring and soft warning thresholds only.
 */
const MODEL_INR_PER_1K_TOKENS: Record<string, { input: number; output: number }> = {
  'gemini-4-hydrogen': { input: 0.04, output: 0.16 },
  'gemini-3.8-flash': { input: 0.015, output: 0.06 },
  'gemini-3.6-flash': { input: 0.012, output: 0.05 },
  'gemini-3.5-flash-lite': { input: 0.008, output: 0.03 },
  'gpt-6-luna': { input: 0.03, output: 0.12 },
  'gpt-6.1-terra': { input: 0.18, output: 0.72 },
};

export function estimateTokenCostInr(params: {
  model?: string | null;
  totalTokens?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
}): number {
  const modelKey = String(params.model || '').toLowerCase();
  const rate = MODEL_INR_PER_1K_TOKENS[modelKey] ?? { input: 0.03, output: 0.12 };
  const inTok = Math.max(0, Number(params.inputTokens ?? 0));
  const outTok = Math.max(0, Number(params.outputTokens ?? 0));
  if (inTok > 0 || outTok > 0) {
    return Number(((inTok / 1000) * rate.input + (outTok / 1000) * rate.output).toFixed(4));
  }
  const total = Math.max(0, Number(params.totalTokens ?? 0));
  // Assume ~65% input / 35% output when only total tokens are reported
  const blended = rate.input * 0.65 + rate.output * 0.35;
  return Number(((total / 1000) * blended).toFixed(4));
}

export function isWrongChapterComplaint(text: string): boolean {
  return /\b(wrong chapter|not this chapter|wrong topic|different chapter|teaching me the wrong|this isn't integral|wrong unit)\b/i.test(
    text || '',
  );
}
