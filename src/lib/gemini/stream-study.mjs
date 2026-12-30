import { GeminiRequestError, buildStudyRequest, providerError } from './request.mjs';
import { readEvents } from '../learning/sse.mjs';

const defaultLimits = { first: 20000, primary: 40000, combined: 65000 };
const retryable = error => error?.kind === 'TIMEOUT' || error?.kind === 'NETWORK'
  || error?.status === 408 || (error?.status >= 500 && error.status < 600);

const networkCodes = new Set(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET','CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);

async function* responseEvents(response, signal, transport) {
  if (transport === 'unary') {
    const payload = await response.json();
    signal.throwIfAborted();
    yield payload;
  } else {
    yield* readEvents(response.body, signal);
  }
}

async function attempt(options, model, signal, firstLimit, finishLimit, fetcher, progress, kind, observe, transport) {
  signal.throwIfAborted();
  const request = buildStudyRequest({ ...options, model, studio: Boolean(options.studio) }, transport === 'stream');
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
  let headersMs;
  let firstEventMs;
  let networkCode;
  let errorKind;
  let usage;
  let completion = 'failed';
  try {
    try {
      response = await fetcher(request.url, { ...request.init, signal: linked });
      headersMs = Math.round(performance.now() - start);
    } catch (error) {
      const code = error?.cause?.code ?? error?.code;
      if (networkCodes.has(code)) networkCode = code;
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
    for await (const event of responseEvents(response, linked, transport)) {
      firstEventMs ??= Math.round(performance.now() - start);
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
      if (text) options.onText?.(answer);
      if (answer.length > 120000 || finishReason === 'MAX_TOKENS') throw new GeminiRequestError('OUTPUT_LIMIT');
    }
    if (finishReason !== 'STOP') throw new GeminiRequestError('NETWORK');
    if (!answer.trim()) throw new GeminiRequestError('EMPTY_RESPONSE');
    completion = 'success';
    return { text: answer, model, firstMs, kind };
  } catch (error) {
    completion = signal.aborted ? 'cancelled' : abort.signal.aborted ? 'timeout' : 'failed';
    errorKind = error instanceof GeminiRequestError ? error.kind : error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'NETWORK';
    signal.throwIfAborted();
    if (abort.signal.aborted) throw new GeminiRequestError('TIMEOUT');
    if (error instanceof GeminiRequestError) throw error;
    throw new GeminiRequestError(error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'NETWORK');
  } finally {
    clearTimeout(first);
    clearTimeout(finish);
    const http = response?.status ?? null;
    const latency = Math.round(performance.now() - start);
    observe?.({
      model, status: completion, http, latency, headersMs, firstEventMs, firstMs,
      finishReason: ['STOP','MAX_TOKENS','SAFETY','RECITATION','LANGUAGE','BLOCKLIST','PROHIBITED_CONTENT','OTHER'].includes(finishReason)
        ? finishReason : undefined,
      errorKind, networkCode, usage: finishReason === 'STOP' && completion === 'success' ? usage : undefined,
      ...(completion === 'timeout' && {
        timeoutPhase: headersMs === undefined ? 'before-headers' : firstMs === undefined ? 'before-visible-text' : 'before-completion',
      }),
    });
    await ledger?.({ usage, status: completion, http, latency });
    abort.abort();
  }
}

/** @param {{signal: AbortSignal, progress?: (phase: 'answering' | 'fallback') => void, fetcher?: typeof fetch, limits?: typeof defaultLimits, transport?: 'stream'|'unary', observe?: (diagnostics: {model: string, status: string, http: number | null, latency: number, headersMs?: number, firstEventMs?: number, firstMs?: number, finishReason?: string, timeoutPhase?: string, errorKind?: string, networkCode?: string, usage?: unknown}) => void}} controls */
export async function streamStudyContent(options, controls) {
  const {
    signal, progress = () => {}, fetcher = globalThis.fetch, limits = defaultLimits, observe, transport = 'stream',
  } = controls;
  const start = performance.now();
  const fallback = transport === 'unary' || options.fallback === false ? null : options.fallback || 'gemini-3.5-flash-lite';
  try {
    return await attempt(options, options.model, signal, limits.first, Math.min(limits.primary, limits.combined), fetcher, progress, options.repair ? 'repair' : 'primary', observe, transport);
  } catch (error) {
    const remaining = Math.floor(limits.combined - (performance.now() - start));
    if (!fallback || signal.aborted || remaining <= 0 || !retryable(error)
      || options.model.replace(/^models\//, '') === fallback.replace(/^models\//, '')) throw error;
    progress('fallback');
    return attempt({ ...options, prompt: options.fallbackPrompt ?? options.prompt }, fallback,
      signal, limits.first, remaining, fetcher, progress, 'fallback', observe, transport);
  }
}
