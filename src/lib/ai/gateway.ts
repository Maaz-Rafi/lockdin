import 'server-only';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aiReservation } from '@/lib/billing/ai';
import { LearningError } from '@/lib/learning/server';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { members, models, type Feature, type GatewayConfig, type Task } from './config';
import { normalizeUsage } from './usage.mjs';

type Options = {
  prompt: string; fallbackPrompt?: string; maxOutputTokens?: number;
  responseSchema?: object; fallback?: string | false; repair?: boolean; evaluationModel?: typeof models[number];
};
type Controls = {
  signal: AbortSignal; progress?: (phase: 'answering'|'fallback') => void;
  limits?: { first: number; primary: number; combined: number };
};
export const quotaEnforcementEnabled = () => process.env.LOCKDIN_AI_ENFORCE_APPROVED === 'true';

export async function readGatewayConfig(db: SupabaseClient) {
  const { data, error } = await db.from('ai_gateway_config').select('settings').eq('singleton', true).single();
  if (error || !data) throw new LearningError(503, 'AI controls are temporarily unavailable.', 'AI_DISABLED');
  return data.settings as GatewayConfig;
}

export function stableAIId(value: string) {
  const hash = createHash('sha256').update(value).digest('hex');
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-4'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);
}

export function aiOperation(db: SupabaseClient, student: string | null, feature: Feature | 'evaluation', id: string, actor?: string) {
  const owner = student ?? 'admin:' + (actor || 'shared');
  async function finish(attempt: string, outcome: { usage?: unknown; status: string; http: number|null; latency: number }) {
    const { error } = await db.rpc('ai_gateway_finish', {
      p_attempt: attempt, p_status: outcome.status, p_http: outcome.http,
      p_latency: outcome.latency, p_usage: normalizeUsage(outcome.usage),
    });
    if (error) console.warn('AI usage finalization failed', { feature, code: error.code });
  }

  async function generate(task: Task, options: Options, controls: Controls) {
    const cfg = await readGatewayConfig(db);
    const route = cfg.tasks[task];
    if (cfg.pause || route?.enabled === false) throw new LearningError(503, 'This AI tool is temporarily paused.', 'AI_DISABLED');
    const primary = (feature === 'evaluation' && student === null ? options.evaluationModel : undefined) ?? route?.model ?? (process.env.GEMINI_MODEL?.trim() || models[0]);
    const requestedFallback = options.fallback === false ? false : route?.fallback ?? options.fallback ?? (process.env.GEMINI_FALLBACK_MODEL?.trim() || models[1]);
    if (!members(models, primary) || cfg.disabledModels.includes(primary))
      throw new LearningError(503, 'The configured AI model is temporarily unavailable.', 'AI_DISABLED');
    const fallback = cfg.fallback && members(models, requestedFallback) && !cfg.disabledModels.includes(requestedFallback)
      && (primary !== models[1] || requestedFallback !== models[0] || route?.allowHigherCostFallback === true) ? requestedFallback : false;
    const maxOutputTokens = Math.min(cfg.maxOutput, route?.maxOutput ?? Infinity, options.maxOutputTokens ?? 2048);
    const estimateOutput = maxOutputTokens;
    const cap = route?.timeoutMs;
    const limits = cap ? {
      first: Math.min(cap, controls.limits?.first ?? 20000), primary: Math.min(cap, controls.limits?.primary ?? 40000),
      combined: Math.min(cap, controls.limits?.combined ?? 65000),
    } : controls.limits;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new LearningError(503, 'Gemini is not configured for this environment.', 'AI_NOT_CONFIGURED');
    const enforce = cfg.enforce && quotaEnforcementEnabled();
    const legacy = aiReservation(db, student);
    return streamStudyContent({
      prompt: options.prompt, fallbackPrompt: options.fallbackPrompt, responseSchema: options.responseSchema, repair: options.repair, apiKey, model: primary, fallback, maxOutputTokens, studio: true,
      thinkingLevel: route?.thinking,
      startAttempt: async (draft: { model: string; kind: string; body: string; signal: AbortSignal }) => {
        const estimateInput = Buffer.byteLength(draft.body, 'utf8') + 128;
        const { data, error } = await db.rpc('ai_gateway_reserve', {
          p_student: student, p_owner: owner, p_request: id, p_feature: feature,
          p_task: task, p_model: draft.model, p_kind: draft.kind,
          p_input: estimateInput, p_output: estimateOutput, p_enforce: enforce,
        });
        if (error || !data) {
          console.warn('AI reservation unavailable', { feature, code: error?.code });
          if (enforce) throw new LearningError(503, 'AI usage could not be verified.', 'AI_DISABLED');
          await legacy(options.prompt, maxOutputTokens);
          draft.signal.throwIfAborted();
          return undefined;
        }
        if (data.error === 'budget') throw new LearningError(429, 'You’ve reached your current AI allowance. Check your usage for the reset date.', 'AI_QUOTA_EXCEEDED');
        if (data.error === 'duplicate' || data.error === 'completed')
          throw new LearningError(409, 'This request is already in progress or saved. Check your recent results.', 'AI_ALREADY_REQUESTED');
        if (data.error === 'size') throw new LearningError(400, 'This request exceeds the model input or output limit. Try a smaller selection.', 'AI_INPUT_LIMIT');
        if (data.error) throw new LearningError(503, 'This AI tool is temporarily unavailable.', 'AI_DISABLED');
        const attempt: string = data.attempt;
        try {
          await legacy(draft.kind === 'fallback' ? options.fallbackPrompt ?? options.prompt : options.prompt, maxOutputTokens);
          draft.signal.throwIfAborted();
          const dispatch = await db.rpc('ai_gateway_dispatch', { p_attempt: attempt });
          if (dispatch.error || dispatch.data !== true) throw new LearningError(503, 'The AI request could not start. Please retry.', 'AI_DISABLED');
        } catch (problem) {
          await finish(attempt, { status: 'cancelled_before_dispatch', http: null, latency: 0 });
          throw problem;
        }
        return (outcome: Parameters<typeof finish>[1]) => finish(attempt, outcome);
      },
    }, { ...controls, limits });
  }
  async function complete() {
    const { error } = await db.rpc('ai_gateway_complete', { p_owner: owner, p_feature: feature, p_request: id });
    if (error) console.warn('AI operation finalization failed', { feature, code: error.code });
  }
  return { generate, complete };
}
