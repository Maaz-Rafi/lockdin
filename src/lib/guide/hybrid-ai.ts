import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { openAIModels, openAIUsage } from '@/lib/ai/openai-responses.mjs';
import { provider } from '@/lib/ai/provider';
import { isHybridGeminiEnabled, resolveStudentHybridChain } from '@/lib/ai/student-runtime-policy.mjs';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { normalizeUsage } from '@/lib/ai/usage.mjs';
import { LearningError } from '@/lib/learning/server';
import { keepWhole } from './draft-view.mjs';
import { parseModelJson, salvageJsonArray } from './model-json.mjs';

export type HybridTier = 'lite' | 'flash' | 'frontier' | 'openai';

function stableId(value: string) {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function tryGeminiCascade(params: {
  db: SupabaseClient;
  studentId: string;
  feature: string;
  task: string;
  preferredTier: HybridTier;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  expectJson?: boolean;
  onText?: (text: string) => void;
}): Promise<{ text: string; model: string; totalTokens: number } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const enabled = isHybridGeminiEnabled({
    provider: provider(),
    isStudent: true,
    hybridGeminiApproved: process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED === 'true',
    hasGeminiKey: Boolean(geminiKey && geminiKey !== 'your-gemini-api-key-here'),
  });
  if (!enabled || params.preferredTier === 'openai') return null;

  const today = Promise.resolve(params.db.rpc('ai_gemini_student_usage', { p_student: params.studentId })).then((reply) => reply, () => null);
  let disabledModels: string[] = [];
  let maxOut = params.maxOutputTokens;
  try {
    const { data: cfgRow } = await params.db
      .from('ai_gateway_config')
      .select('settings')
      .eq('singleton', true)
      .maybeSingle();
    const s = (cfgRow?.settings ?? {}) as { pause?: boolean; disabledModels?: string[]; maxOutput?: number };
    if (s.pause) return null;
    if (Array.isArray(s.disabledModels)) disabledModels = s.disabledModels.map(String);
    if (typeof s.maxOutput === 'number' && s.maxOutput > 0) maxOut = Math.min(maxOut, s.maxOutput);
  } catch {
    // proceed cleanly with defaults
  }

  let usageByModel: Record<string, number> = {};
  try {
    const { data: usageData, error } = (await today) ?? { data: null, error: true };
    if (!error && usageData && typeof usageData === 'object' && !Array.isArray(usageData)) {
      usageByModel = usageData as Record<string, number>;
    }
  } catch {
    usageByModel = {};
  }

  const chain = resolveStudentHybridChain({
    task: params.task,
    preferredTier: params.preferredTier,
    usageByModel,
    disabledModels,
  });
  if (!chain.length) return null;

  const baseSignal = params.signal ?? new AbortController().signal;
  const baseReqId = randomUUID();

  for (let idx = 0; idx < chain.length; idx += 1) {
    if (baseSignal.aborted) break;
    const modelId = chain[idx];
    const geminiReqId = stableId(`${baseReqId}:guide:${modelId}`);
    let capturedUsage: unknown;
    let written = '';
    try {
      const result = await streamStudyContent(
        {
          prompt: params.prompt,
          fallbackPrompt: undefined,
          responseSchema: undefined,
          repair: false,
          apiKey: geminiKey,
          model: modelId,
          fallback: false,
          maxOutputTokens: maxOut,
          studio: Boolean(params.expectJson),
          onText: (text: string) => { written = text; params.onText?.(text); },
          startAttempt: async (draft: { model: string; kind: string; body: string; signal: AbortSignal }) => {
            const estimateInput = Buffer.byteLength(draft.body, 'utf8') + 128;
            const { data, error } = await params.db.rpc('ai_student_reserve', {
              p_student: params.studentId,
              p_request: geminiReqId,
              p_feature: params.feature,
              p_task: params.task,
              p_model: modelId,
              p_kind: idx === 0 ? 'primary' : 'fallback',
              p_input: estimateInput,
              p_output: maxOut,
            });
            if (error || !data || data.error) {
              throw new LearningError(503, 'Gemini candidate skipped.', data?.error || 'AI_DISABLED');
            }
            const attemptId = String(data.attempt);
            try {
              draft.signal.throwIfAborted();
              const dispatch = await params.db.rpc('ai_gateway_dispatch', { p_attempt: attemptId });
              if (dispatch.error || dispatch.data !== true) {
                throw new LearningError(503, 'Could not dispatch Gemini attempt.', 'AI_DISABLED');
              }
            } catch (err) {
              await params.db.rpc('ai_gateway_finish', {
                p_attempt: attemptId,
                p_status: 'cancelled_before_dispatch',
                p_http: null,
                p_latency: 0,
                p_usage: normalizeUsage(undefined),
              });
              throw err;
            }
            return async (outcome: { usage?: unknown; status: string; http: number | null; latency: number }) => {
              capturedUsage = outcome.usage;
              await params.db.rpc('ai_gateway_finish', {
                p_attempt: attemptId,
                p_status: outcome.status,
                p_http: outcome.http,
                p_latency: outcome.latency,
                p_usage: normalizeUsage(outcome.usage),
              });
            };
          },
        },
        {
          signal: baseSignal,
          limits: {
            // Long lessons may think longer before the first word. Everything else moves on to the next model.
            first: Math.min(params.timeoutMs > 100000 ? 18000 : 12000, params.timeoutMs),
            primary: params.timeoutMs,
            combined: params.timeoutMs + 15000,
          },
        },
      );

      const text = String(result.text || '').trim();
      if (!text) continue;
      if (params.expectJson) {
        if (!parseModelJson(text)) continue;
      }

      const usage = normalizeUsage(capturedUsage);
      return {
        text,
        model: modelId,
        totalTokens: Number(usage.total ?? 0),
      };
    } catch (err) {
      if (baseSignal.aborted) break;
      console.warn('Guide Hybrid Gemini candidate failed, cascading', {
        feature: params.feature,
        task: params.task,
        model: modelId,
        err: err instanceof Error ? err.message.slice(0, 80) : 'unknown',
      });
      // Cut off near the end: what is there is a real answer, and starting over would double the wait.
      const kept = params.expectJson ? '' : keepWhole(written);
      if (kept) return { text: kept, model: modelId, totalTokens: Number(normalizeUsage(capturedUsage).total ?? 0) };
    }
  }

  return null;
}

function unwrapAccidentalJsonContent(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return trimmed;
  try {
    const parsed = JSON.parse(trimmed) as { content?: unknown };
    if (typeof parsed.content === 'string' && parsed.content.trim()) {
      return parsed.content.trim();
    }
  } catch {
    // not JSON, leave untouched
  }
  return trimmed;
}

export async function runHybridGuideText(params: {
  db: SupabaseClient;
  studentId: string;
  feature?: string;
  task?: string;
  preferredTier?: HybridTier;
  instructions: string;
  input: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  openAIModelOverride?: string;
  enableWebSearch?: boolean;
  /** Gets everything written so far, every time a bit more arrives. */
  onText?: (text: string) => void;
}): Promise<{ text: string; provider: 'gemini' | 'openai'; model: string; totalTokens: number } | null> {
  const maxOutputTokens = params.maxOutputTokens ?? 1800;
  const timeoutMs = params.timeoutMs ?? 28000;
  const combinedPrompt = `${params.instructions}\n\n${params.input}`;

  // When chapter notes are empty/thin and web search is requested, prefer OpenAI Responses API web_search tool directly
  if (!params.enableWebSearch) {
    const geminiHit = await tryGeminiCascade({
      db: params.db,
      studentId: params.studentId,
      feature: params.feature ?? 'guide_mode',
      task: params.task ?? 'source-guide',
      preferredTier: params.preferredTier ?? 'flash',
      prompt: combinedPrompt,
      maxOutputTokens,
      timeoutMs,
      signal: params.signal,
      expectJson: false,
      onText: params.onText,
    });

    if (geminiHit) {
      return { ...geminiHit, text: unwrapAccidentalJsonContent(geminiHit.text), provider: 'gemini' };
    }
  }

  const openAIKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAIKey) {
    // Fall back to Gemini knowledge if OpenAI key is unavailable even when web search was requested
    if (params.enableWebSearch) {
      const fallbackGem = await tryGeminiCascade({
        db: params.db,
        studentId: params.studentId,
        feature: params.feature ?? 'guide_mode',
        task: params.task ?? 'source-guide',
        preferredTier: params.preferredTier ?? 'frontier',
        prompt: combinedPrompt,
        maxOutputTokens,
        timeoutMs,
        signal: params.signal,
        expectJson: false,
        onText: params.onText,
      });
      if (fallbackGem) {
        return { ...fallbackGem, text: unwrapAccidentalJsonContent(fallbackGem.text), provider: 'gemini' };
      }
    }
    return null;
  }

  const model = params.openAIModelOverride || process.env.OPENAI_GUIDE_MODEL?.trim() || openAIModels[0];
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const sig = params.signal ? AbortSignal.any([params.signal, timeoutSignal]) : timeoutSignal;
  const response = await openAIOrBudgetStop(params.db, params.studentId, params.task ?? 'source-guide', {
    model,
    instructions: params.instructions,
    input: params.input,
    max_output_tokens: maxOutputTokens,
    reasoning: { effort: 'low' },
    store: false,
    ...(params.enableWebSearch ? { tools: [{ type: 'web_search' as const }] } : {}),
  }, sig, params.onText);
  if (!response) return null;

  const outputText = unwrapAccidentalJsonContent(String(response.output_text || ''));
  if (!outputText) return null;
  const usage = openAIUsage(response.usage);
  return {
    text: outputText,
    provider: 'openai',
    model,
    totalTokens: Number(usage.totalTokenCount ?? 0),
  };
}

type OpenAIReply = { output_text?: string; usage?: unknown };

/** Runs one budgeted OpenAI call. Returns null when the student's allowance is used up. */
async function openAIOrBudgetStop(
  db: SupabaseClient,
  studentId: string,
  task: string,
  payload: Record<string, unknown>,
  signal: AbortSignal,
  onText?: (text: string) => void,
): Promise<OpenAIReply | null> {
  const client = budgetedOpenAI({ db, studentId, task });
  let written = '';
  try {
    const reply = await client.responses.create(
      { ...payload, ...(onText ? { stream: true } : {}) } as unknown as Parameters<typeof client.responses.create>[0],
      { signal },
    );
    if (!onText) return reply as OpenAIReply;
    let usage: unknown;
    for await (const event of reply as unknown as AsyncIterable<{ type: string; delta?: string; response?: { usage?: unknown } }>) {
      if (event.type === 'response.output_text.delta' && event.delta) {
        written += event.delta;
        onText(written);
      } else if (event.response?.usage) usage = event.response.usage;
    }
    return { output_text: written, usage };
  } catch (error) {
    const kept = keepWhole(written);
    if (kept) return { output_text: kept };
    if (error instanceof LearningError && ['AI_QUOTA_EXCEEDED', 'AI_BUSY'].includes(error.code ?? '')) return null;
    throw error;
  }
}

export async function runHybridGuideJson<T = Record<string, unknown>>(params: {
  db: SupabaseClient;
  studentId: string;
  feature?: string;
  task?: string;
  preferredTier?: HybridTier;
  instructions: string;
  input: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Name of the array that matters: complete items are kept even when the reply was cut off. */
  salvageKey?: string;
  /** Gets the raw JSON written so far, every time a bit more arrives. */
  onText?: (text: string) => void;
}): Promise<{ data: T; rawText: string; provider: 'gemini' | 'openai'; model: string; totalTokens: number } | null> {
  const maxOutputTokens = params.maxOutputTokens ?? 1800;
  const timeoutMs = params.timeoutMs ?? 28000;
  const jsonPrompt = `${params.instructions}\nReturn ONLY valid JSON matching the requested fields.\n\n${params.input}`;

  const geminiHit = await tryGeminiCascade({
    db: params.db,
    studentId: params.studentId,
    feature: params.feature ?? 'guide_mode',
    task: params.task ?? 'source-guide',
    preferredTier: params.preferredTier ?? 'flash',
    prompt: jsonPrompt,
    maxOutputTokens,
    timeoutMs,
    signal: params.signal,
    expectJson: true,
    onText: params.onText,
  });

  if (geminiHit) {
    const data = parseModelJson(geminiHit.text);
    if (data) {
      return {
        data: data as T,
        rawText: geminiHit.text,
        provider: 'gemini',
        model: geminiHit.model,
        totalTokens: geminiHit.totalTokens,
      };
    }
  }

  const openAIKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAIKey) return null;

  const model = process.env.OPENAI_GUIDE_MODEL?.trim() || openAIModels[0];
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const sig = params.signal ? AbortSignal.any([params.signal, timeoutSignal]) : timeoutSignal;
  const response = await openAIOrBudgetStop(params.db, params.studentId, params.task ?? 'source-guide', {
    model,
    instructions: `${params.instructions}\nReturn ONLY valid JSON.`,
    input: params.input,
    max_output_tokens: maxOutputTokens,
    reasoning: { effort: 'low' },
    store: false,
    text: { format: { type: 'json_object' } },
  }, sig, params.onText);
  if (!response) return null;

  const rawText = String(response.output_text || '').trim();
  let data = parseModelJson(rawText);
  if (!data && params.salvageKey) {
    const items = salvageJsonArray(rawText, params.salvageKey);
    if (items.length) data = { [params.salvageKey]: items };
  }
  if (!data) return null;
  const usage = openAIUsage(response.usage);
  return {
    data: data as T,
    rawText,
    provider: 'openai',
    model,
    totalTokens: Number(usage.totalTokenCount ?? 0),
  };
}
