import 'server-only';
import OpenAI from 'openai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { openAIAllowedEnvironment } from '@/lib/ai/provider';
import { estimateReserveInput } from '@/lib/ai/openai-budget.mjs';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { parseModelJson } from '@/lib/guide/model-json.mjs';
import { openCharge, type Payer } from './ledger';

export const LUNA = 'gpt-6-luna';
export const FLASH_LITE = 'gemini-3.5-flash-lite';
export type TutorModel = typeof LUNA | typeof FLASH_LITE;

const geminiKey = () => {
  const key = process.env.GEMINI_API_KEY?.trim() || '';
  return key === 'your-gemini-api-key-here' ? '' : key;
};

/** Gemini follows the same approval switches as the rest of the site. */
export const geminiReady = (forStudent: boolean) =>
  Boolean(geminiKey()) &&
  (process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED === 'true' ||
    (!forStudent && process.env.LOCKDIN_GEMINI_APP_USE_APPROVED === 'true'));

/** The same switches as every other live OpenAI call: right environment, approved, and a key. */
export const lunaReady = () =>
  openAIAllowedEnvironment() && process.env.LOCKDIN_OPENAI_LIVE_APPROVED === 'true' && Boolean(process.env.OPENAI_API_KEY?.trim());

type Ask = {
  db: SupabaseClient;
  payer: Payer;
  task: string;
  instructions: string;
  input: string;
  maxOutput: number;
  timeoutMs: number;
  effort?: 'low' | 'medium';
  kind?: 'primary' | 'fallback';
  /** PDFs the model should read itself. Luna only. */
  files?: Array<{ name: string; data: Buffer }>;
};

const count = (value: unknown) => (Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : 0);

async function askLuna(ask: Ask): Promise<unknown> {
  const estimate = estimateReserveInput(ask.instructions + ask.input) + (ask.files?.length ?? 0) * 25000;
  const settle = await openCharge(ask.db, ask.payer, {
    task: ask.task, model: LUNA, input: Math.min(estimate, 60000), output: ask.maxOutput, kind: ask.kind,
  });
  if (!settle) return null;
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
    const reply = await client.responses.create(
      {
        model: LUNA,
        instructions: `${ask.instructions}\nReturn ONLY valid JSON.`,
        input: ask.files?.length
          ? [{ role: 'user', content: [
              ...ask.files.map((file) => ({ type: 'input_file', filename: file.name, file_data: `data:application/pdf;base64,${file.data.toString('base64')}` })),
              { type: 'input_text', text: `Answer in JSON.\n\n${ask.input}` },
            ] }]
          : `Answer in JSON.\n\n${ask.input}`,
        max_output_tokens: ask.maxOutput,
        reasoning: { effort: ask.effort ?? 'low' },
        store: false,
        text: { format: { type: 'json_object' } },
      } as unknown as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.timeout(ask.timeoutMs) },
    ) as { output_text?: string; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
    await settle('success', {
      input: count(reply.usage?.input_tokens),
      visible: count(reply.usage?.output_tokens),
      cached: Math.min(count(reply.usage?.input_tokens_details?.cached_tokens), count(reply.usage?.input_tokens)),
    }, 200);
    return parseModelJson(reply.output_text ?? '');
  } catch (error) {
    const http = Number((error as { status?: number })?.status) || null;
    // A refused request (4xx) was never billed. A timeout may have been, so its estimate stays booked.
    await settle(http ? 'failed' : 'timeout', http ? { input: 0 } : undefined, http);
    console.warn('AI Tutor: Luna call failed', { task: ask.task, http });
    return null;
  }
}

type WebReply = {
  output_text?: string;
  output?: Array<{
    type?: string;
    action?: { type?: string };
    content?: Array<{ annotations?: Array<{ type?: string; url?: string; title?: string }> }>;
  }>;
  tool_usage?: { web_search?: { num_requests?: number } };
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } };
};
/** The price list counts one web search as one "input token" of this model. */
export const WEB_SEARCH = 'gpt-web-search';

/**
 * Lets Luna look something up. Both the words and every search are booked before the call, so a search
 * never happens off the books. Returns plain text plus the pages it leaned on, or null.
 */
export async function searchWeb(ask: Ask, maxSearches = 2): Promise<{ text: string; sources: Array<{ title: string; url: string }> } | null> {
  if (!lunaReady()) return null;
  const settleSearch = await openCharge(ask.db, ask.payer, { task: ask.task, model: WEB_SEARCH, input: maxSearches, output: 1, kind: ask.kind });
  if (!settleSearch) return null;
  let settle: Awaited<ReturnType<typeof openCharge>> = null;
  try {
    settle = await openCharge(ask.db, ask.payer, { task: ask.task, model: LUNA, input: 30000, output: ask.maxOutput, kind: ask.kind });
  } catch (error) {
    await settleSearch('failed', { input: 0 });
    throw error;
  }
  if (!settle) {
    await settleSearch('failed', { input: 0 });
    return null;
  }
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
    const reply = await client.responses.create(
      {
        model: LUNA,
        instructions: ask.instructions,
        input: ask.input,
        max_output_tokens: ask.maxOutput,
        max_tool_calls: maxSearches,
        reasoning: { effort: ask.effort ?? 'low' },
        store: false,
        tools: [{ type: 'web_search', search_context_size: 'medium', user_location: { type: 'approximate', country: 'IN' } }],
      } as unknown as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.timeout(ask.timeoutMs) },
    ) as WebReply;
    const calls = (reply.output ?? []).filter((item) => item.type === 'web_search_call');
    const searches = reply.tool_usage?.web_search?.num_requests ?? calls.filter((item) => !['open_page', 'find_in_page'].includes(item.action?.type ?? '')).length;
    await Promise.all([
      settleSearch('success', { input: count(searches) }, 200),
      settle('success', {
        input: count(reply.usage?.input_tokens),
        visible: count(reply.usage?.output_tokens),
        cached: Math.min(count(reply.usage?.input_tokens_details?.cached_tokens), count(reply.usage?.input_tokens)),
      }, 200),
    ]);
    const text = (reply.output_text ?? '').trim();
    if (!text) return null;
    const sources = (reply.output ?? []).flatMap((item) => item.content ?? []).flatMap((part) => part.annotations ?? [])
      .filter((note) => note.type === 'url_citation' && note.url)
      .map((note) => ({ title: String(note.title ?? ''), url: String(note.url) }));
    return { text, sources };
  } catch (error) {
    const http = Number((error as { status?: number })?.status) || null;
    const used = http ? { input: 0 } : undefined;
    await Promise.all([settleSearch(http ? 'failed' : 'timeout', used, http), settle(http ? 'failed' : 'timeout', used, http)]);
    console.warn('AI Tutor: web search failed', { task: ask.task, http });
    return null;
  }
}

async function askGemini(ask: Ask): Promise<unknown> {
  const prompt = `${ask.instructions}\nReturn ONLY valid JSON.\n\n${ask.input}`;
  const settle = await openCharge(ask.db, ask.payer, {
    task: ask.task, model: FLASH_LITE, input: Math.min(estimateReserveInput(prompt), 60000), output: ask.maxOutput, kind: ask.kind,
  });
  if (!settle) return null;
  try {
    const result = await streamStudyContent(
      {
        prompt, fallbackPrompt: undefined, responseSchema: undefined, repair: false,
        apiKey: geminiKey(), model: FLASH_LITE, fallback: false, maxOutputTokens: ask.maxOutput, studio: true,
        startAttempt: async () =>
          async (outcome: { usage?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number }; status: string; http: number | null }) =>
            settle(outcome.status === 'success' ? 'success' : 'failed', {
              input: count(outcome.usage?.promptTokenCount),
              visible: count(outcome.usage?.candidatesTokenCount),
              thinking: count(outcome.usage?.thoughtsTokenCount),
              cached: Math.min(count(outcome.usage?.cachedContentTokenCount), count(outcome.usage?.promptTokenCount)),
            }, outcome.http),
      },
      {
        signal: AbortSignal.timeout(ask.timeoutMs),
        limits: { first: Math.min(12000, ask.timeoutMs), primary: ask.timeoutMs, combined: ask.timeoutMs },
      },
    );
    return parseModelJson(String(result.text ?? ''));
  } catch (error) {
    await settle('failed', { input: 0 });
    console.warn('AI Tutor: Gemini call failed', { task: ask.task, name: error instanceof Error ? error.name : 'unknown' });
    return null;
  }
}

/**
 * Tries the given models in order until one gives an answer the caller accepts.
 * A student's own limit is never skipped: that error goes straight back to them.
 */
export async function askTutorAI<T>(ask: Ask, order: TutorModel[], accept: (data: unknown) => T | null): Promise<T | null> {
  const forStudent = 'student' in ask.payer;
  let tried = 0;
  for (const model of order) {
    if (model === FLASH_LITE ? ask.files?.length || !geminiReady(forStudent) : !lunaReady()) continue;
    const data = await (model === FLASH_LITE ? askGemini : askLuna)({ ...ask, kind: tried ? 'fallback' : 'primary' });
    tried += 1;
    const good = data ? accept(data) : null;
    if (good) return good;
  }
  return null;
}
