import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { LearningError } from '@/lib/learning/server';
import { openAIModels, openAIUsage } from './openai-responses.mjs';
import { estimateReserveInput, nextOutputReservation } from './openai-budget.mjs';
import { normalizeUsage } from './usage.mjs';

type CreateParams = Parameters<OpenAI['responses']['create']>[0];
type CreateOptions = Parameters<OpenAI['responses']['create']>[1];

/** Too many calls at this exact moment, across all students. It clears in seconds. */
export const AI_BUSY_WAIT_MS = [900, 1800, 3000];
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const aiBusyError = () =>
  new LearningError(503, 'Lots of people are studying right now. Try again in a few seconds.', 'AI_BUSY');

async function finish(
  db: SupabaseClient,
  attempt: string,
  outcome: { status: string; http: number | null; latency: number; usage?: unknown },
) {
  const { error } = await db.rpc('ai_openai_finish', {
    p_attempt: attempt,
    p_status: outcome.status,
    p_http: outcome.http,
    p_latency: outcome.latency,
    p_usage: normalizeUsage(outcome.usage ? openAIUsage(outcome.usage) : undefined),
  });
  if (error) console.warn('Guide AI usage finalization failed', { code: error.code });
}

/**
 * An OpenAI client whose `responses.create` counts against the student's monthly allowance.
 * Every Guide feature goes through this, so Lockie, quizzes and explanations share one budget.
 * Throws LearningError('AI_QUOTA_EXCEEDED') when the allowance is used up, so callers can fall back
 * to a cheaper model or saved notes.
 */
export function budgetedOpenAI(params: {
  db: SupabaseClient;
  studentId: string;
  task: string;
  feature?: string;
}): OpenAI {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
  const create = client.responses.create.bind(client.responses) as (
    body: CreateParams,
    options?: CreateOptions,
  ) => Promise<unknown>;

  async function reserve(payload: Record<string, unknown>, model: string, request: string) {
    const hasSearch = Array.isArray(payload.tools) && payload.tools.some((t) => (t as { type?: string })?.type === 'web_search');
    const input = estimateReserveInput(JSON.stringify(payload), hasSearch);
    let output = Number(payload.max_output_tokens) || 2048;
    let waited = 0;
    for (let guard = 0; guard < 10; guard += 1) {
      const { data, error } = await params.db.rpc('ai_openai_reserve', {
        p_student: params.studentId,
        p_owner: params.studentId,
        p_request: request,
        p_feature: params.feature ?? 'guide_mode',
        p_task: params.task,
        p_model: model,
        p_kind: 'primary',
        p_input: input,
        p_output: output,
      });
      if (error || !data) throw new LearningError(503, 'AI usage could not be verified.', 'AI_DISABLED');
      if (data.attempt) return { attempt: String(data.attempt), output };
      if (data.error === 'size') {
        const smaller = nextOutputReservation(output);
        if (!smaller)
          throw new LearningError(422, 'That is too much to read in one go. Try a smaller section.', 'AI_INPUT_LIMIT');
        output = smaller;
        continue;
      }
      if (data.error === 'busy') {
        if (waited >= AI_BUSY_WAIT_MS.length) throw aiBusyError();
        await sleep(AI_BUSY_WAIT_MS[waited]);
        waited += 1;
        continue;
      }
      if (data.error === 'budget') {
        throw new LearningError(
          429,
          'Your AI allowance is used up for now. Check your usage for the reset date.',
          'AI_QUOTA_EXCEEDED',
        );
      }
      throw new LearningError(503, 'AI is unavailable for this account right now.', 'AI_DISABLED');
    }
    throw new LearningError(503, 'AI usage could not be verified.', 'AI_DISABLED');
  }

  client.responses.create = (async (body: CreateParams, options?: CreateOptions) => {
    const payload = { ...(body as unknown as Record<string, unknown>) };
    const model = openAIModels.includes(String(payload.model)) ? String(payload.model) : openAIModels[0];
    payload.model = model;
    const request = randomUUID();
    const held = await reserve(payload, model, request);
    payload.max_output_tokens = held.output;

    const started = performance.now();
    const latency = () => Math.round(performance.now() - started);
    const dispatch = await params.db.rpc('ai_openai_dispatch', { p_attempt: held.attempt });
    if (dispatch.error || dispatch.data !== true) {
      await finish(params.db, held.attempt, { status: 'cancelled_before_dispatch', http: null, latency: 0 });
      throw new LearningError(503, 'The AI request could not start. Please retry.', 'AI_DISABLED');
    }

    let result: unknown;
    try {
      result = await create(payload as unknown as CreateParams, options);
    } catch (error) {
      const http = Number.isInteger((error as { status?: number })?.status) ? (error as { status: number }).status : null;
      const aborted = Boolean((options as { signal?: AbortSignal } | undefined)?.signal?.aborted);
      await finish(params.db, held.attempt, { status: aborted ? 'timeout' : 'failed', http, latency: latency() });
      throw error;
    }

    if (!payload.stream) {
      await finish(params.db, held.attempt, {
        status: 'success',
        http: 200,
        latency: latency(),
        usage: (result as { usage?: unknown }).usage,
      });
      const done = await params.db.rpc('ai_gateway_complete', {
        p_owner: params.studentId,
        p_feature: params.feature ?? 'guide_mode',
        p_request: request,
      });
      if (done.error) console.warn('Guide AI completion failed', { code: done.error.code });
      return result;
    }

    // Streaming: pass events straight through and settle the reservation when the stream ends.
    const events = result as AsyncIterable<{ type: string; response?: { usage?: unknown } }>;
    return (async function* () {
      let usage: unknown;
      let status = 'cancelled';
      try {
        for await (const event of events) {
          if (event.type === 'response.completed') {
            usage = event.response?.usage;
            status = 'success';
          } else if (event.type === 'response.failed' || event.type === 'response.incomplete') {
            usage = event.response?.usage;
            status = 'failed';
          }
          yield event;
        }
      } finally {
        await finish(params.db, held.attempt, { status, http: 200, latency: latency(), usage });
      }
    })();
  }) as unknown as OpenAI['responses']['create'];

  return client;
}
