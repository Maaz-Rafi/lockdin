import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { openAIModels, openAIUsage } from '@/lib/ai/openai-responses.mjs';
import { provider } from '@/lib/ai/provider';
import { isHybridGeminiEnabled, resolveStudentHybridChain } from '@/lib/ai/student-runtime-policy.mjs';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { normalizeUsage } from '@/lib/ai/usage.mjs';
import { LearningError } from '@/lib/learning/server';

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
}): Promise<{ text: string; model: string; totalTokens: number } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const enabled = isHybridGeminiEnabled({
    provider: provider(),
    isStudent: true,
    hybridGeminiApproved: process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED === 'true',
    hasGeminiKey: Boolean(geminiKey && geminiKey !== 'your-gemini-api-key-here'),
  });
  if (!enabled || params.preferredTier === 'openai') return null;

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
    const { data: usageData, error } = await params.db.rpc('ai_gemini_student_usage', {
      p_student: params.studentId,
    });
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
          startAttempt: async (draft: { model: string; kind: string; body: string; signal: AbortSignal }) => {
            const estimateInput = Buffer.byteLength(draft.body, 'utf8') + 128;
            const { data, error } = await params.db.rpc('ai_gateway_reserve', {
              p_student: params.studentId,
              p_owner: params.studentId,
              p_request: geminiReqId,
              p_feature: params.feature,
              p_task: params.task,
              p_model: modelId,
              p_kind: idx === 0 ? 'primary' : 'fallback',
              p_input: estimateInput,
              p_output: maxOut,
              p_enforce: false,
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
            first: Math.min(18000, params.timeoutMs),
            primary: params.timeoutMs,
            combined: params.timeoutMs + 15000,
          },
        },
      );

      const text = String(result.text || '').trim();
      if (!text) continue;
      if (params.expectJson) {
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) continue;
        JSON.parse(jsonMatch[0]);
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
      });
      if (fallbackGem) {
        return { ...fallbackGem, text: unwrapAccidentalJsonContent(fallbackGem.text), provider: 'gemini' };
      }
    }
    return null;
  }

  const model = params.openAIModelOverride || process.env.OPENAI_GUIDE_MODEL?.trim() || openAIModels[0];
  const client = new OpenAI({ apiKey: openAIKey });
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const sig = params.signal ? AbortSignal.any([params.signal, timeoutSignal]) : timeoutSignal;

  const response = await client.responses.create(
    {
      model,
      instructions: params.instructions,
      input: params.input,
      max_output_tokens: maxOutputTokens,
      ...(params.enableWebSearch ? { tools: [{ type: 'web_search' as const }] } : {}),
    } as Parameters<typeof client.responses.create>[0],
    { signal: sig },
  );

  const outputText = unwrapAccidentalJsonContent(String((response as { output_text?: string }).output_text || ''));
  if (!outputText) return null;
  const usage = openAIUsage((response as { usage?: unknown }).usage);
  return {
    text: outputText,
    provider: 'openai',
    model,
    totalTokens: Number(usage.totalTokenCount ?? 0),
  };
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
  });

  if (geminiHit) {
    const match = geminiHit.text.match(/\{[\s\S]*\}/);
    if (match) {
      return {
        data: JSON.parse(match[0]) as T,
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
  const client = new OpenAI({ apiKey: openAIKey });
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const sig = params.signal ? AbortSignal.any([params.signal, timeoutSignal]) : timeoutSignal;

  const response = await client.responses.create(
    {
      model,
      instructions: `${params.instructions}\nReturn ONLY valid JSON.`,
      input: params.input,
      max_output_tokens: maxOutputTokens,
      text: { format: { type: 'json_object' } },
    },
    { signal: sig },
  );

  const rawText = String(response.output_text || '').trim();
  const match = rawText.match(/\{[\s\S]*\}/);
  if (!match) return null;
  const usage = openAIUsage(response.usage);
  return {
    data: JSON.parse(match[0]) as T,
    rawText,
    provider: 'openai',
    model,
    totalTokens: Number(usage.totalTokenCount ?? 0),
  };
}
