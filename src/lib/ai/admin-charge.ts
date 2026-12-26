import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { openCharge } from '@/lib/tutor/ledger';
import { estimateReserveInput } from './openai-budget.mjs';

type Reply = { usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
const count = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));
/** The ledger refuses to book more than this in one call. The real numbers are written down afterwards. */
const MAX_INPUT = 64000;
const MAX_OUTPUT = 16000;

/**
 * Runs one OpenAI call that LOCKD.IN pays for itself and writes its real cost into the AI ledger,
 * so Admin usage shows it. The call does not happen when it cannot be booked.
 */
export async function adminOpenAI<T>(
  db: SupabaseClient,
  call: { owner: string; task: string; model: string; prompt: string; extraInput?: number; output: number },
  run: () => Promise<T>,
): Promise<T> {
  const settle = await openCharge(db, { shared: `admin:${call.owner}` }, {
    task: call.task, model: call.model, feature: 'admin', output: Math.min(call.output, MAX_OUTPUT),
    input: Math.min(estimateReserveInput(call.prompt) + (call.extraInput ?? 0), MAX_INPUT),
  });
  if (!settle) throw new LearningError(503, 'AI is paused, or this model is switched off, in AI Management.', 'AI_DISABLED');
  try {
    const reply = await run();
    const usage = (reply as Reply).usage;
    await settle('success', usage ? {
      input: count(usage.input_tokens),
      visible: count(usage.output_tokens),
      cached: Math.min(count(usage.input_tokens_details?.cached_tokens), count(usage.input_tokens)),
    } : undefined, 200);
    return reply;
  } catch (error) {
    // Refused by OpenAI costs nothing. Cut off halfway may still be billed, so the estimate stays.
    const http = Number((error as { status?: number })?.status) || null;
    await settle(http ? 'failed' : 'timeout', http ? { input: 0 } : undefined, http);
    throw error;
  }
}
