import { GeminiRequestError, buildStudyRequest, providerError } from './request.mjs';
import { readEvents } from '../learning/sse.mjs';

const defaultLimits = { first: 20000, primary: 40000, combined: 65000 };
const retryable = error => error?.kind === 'TIMEOUT' || error?.kind === 'NETWORK'
  || error?.status === 408 || (error?.status >= 500 && error.status < 600);

async function attempt(options, model, signal, firstLimit, finishLimit, fetcher, progress, kind) {
  signal.throwIfAborted();
  const request = buildStudyRequest({ ...options, model, studio: true }, true);
  await options.beforeAttempt?.(options.prompt, options.maxOutputTokens ?? 2048);
  const ledger = await options.startAttempt?.({ model, kind, body: request.init.body, signal });
  const abort = new AbortController();
  const linked = AbortSignal.any([signal, abort.signal]);
  const first = setTimeout(() => abort.abort(), Math.min(firstLimit, finishLimit));
  const finish = setTimeout(() => abort.abort(), finishLimit);
  const start = performance.now();
  let response;
  let answer = '';
  let finishReason;
  let firstMs;
  let usage;
  let completion = 'failed';
  try {
    try {
      response = await fetcher(request.url, { ...request.init, signal: linked });
    } catch {
      signal.throwIfAborted();
      throw new GeminiRequestError(abort.signal.aborted ? 'TIMEOUT' : 'NETWORK');
    }
    if (!response.ok) {
      if (response.status !== 400) {
        void response.body?.cancel().catch(() => {});
        const delay = response.status === 429 ? Number(response.headers.get('retry-after')) : 0;
        throw new GeminiRequestError('HTTP', response.status, [], undefined,
          Number.isFinite(delay) && delay > 0 ? Math.ceil(delay) : undefined);
      }
      throw await providerError(response);
    }
    for await (const event of readEvents(response.body, linked)) {
      if (event.usageMetadata) usage = event.usageMetadata;
      if (event.error) throw new GeminiRequestError('HTTP', Number(event.error.code));
      const candidate = event.candidates?.[0];
      finishReason = candidate?.finishReason || finishReason;
      if (event.promptFeedback?.blockReason || ['SAFETY','RECITATION','LANGUAGE','BLOCKLIST','PROHIBITED_CONTENT'].includes(finishReason)) {
        throw new GeminiRequestError('BLOCKED', undefined, [], { promptFeedback: { blockReason: 'BLOCKED' } });
      }
      const text = (candidate?.content?.parts || [])
        .filter(part => !part.thought && typeof part.text === 'string')
        .map(part => part.text).join('');
      if (firstMs === undefined && text.trim()) {
        firstMs = Math.round(performance.now() - start);
        clearTimeout(first);
        progress('answering');
      }
      answer += text;
      if (answer.length > (options.maxOutputTokens ? 36000 : 14000) || finishReason === 'MAX_TOKENS') throw new GeminiRequestError('OUTPUT_LIMIT');
    }
    if (finishReason !== 'STOP') throw new GeminiRequestError('NETWORK');
    if (!answer.trim()) throw new GeminiRequestError('EMPTY_RESPONSE');
    completion = 'success';
    return { text: answer, model, firstMs, kind };
  } catch (error) {
    completion = signal.aborted ? 'cancelled' : abort.signal.aborted ? 'timeout' : 'failed';
    signal.throwIfAborted();
    if (abort.signal.aborted) throw new GeminiRequestError('TIMEOUT');
    if (error instanceof GeminiRequestError) throw error;
    throw new GeminiRequestError(error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'NETWORK');
  } finally {
    clearTimeout(first);
    clearTimeout(finish);
    await ledger?.({ usage, status: completion, http: response?.status ?? null, latency: Math.round(performance.now() - start) });
    abort.abort();
  }
}

/** @param {{signal: AbortSignal, progress?: (phase: 'answering' | 'fallback') => void, fetcher?: typeof fetch, limits?: typeof defaultLimits}} controls */
export async function streamStudyContent(options, controls) {
  const {
    signal, progress = () => {}, fetcher = globalThis.fetch, limits = defaultLimits,
  } = controls;
  const start = performance.now();
  const fallback = options.fallback === false ? null : options.fallback || 'gemini-3.5-flash-lite';
  try {
    return await attempt(options, options.model, signal, limits.first, Math.min(limits.primary, limits.combined), fetcher, progress, options.repair ? 'repair' : 'primary');
  } catch (error) {
    const remaining = Math.floor(limits.combined - (performance.now() - start));
    if (!fallback || signal.aborted || remaining <= 0 || !retryable(error)
      || options.model.replace(/^models\//, '') === fallback.replace(/^models\//, '')) throw error;
    progress('fallback');
    return attempt({ ...options, prompt: options.fallbackPrompt ?? options.prompt }, fallback,
      signal, limits.first, remaining, fetcher, progress, 'fallback');
  }
}
