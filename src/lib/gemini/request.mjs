// Called only by the server-authorized companion. No secrets are read at module scope.
export class GeminiRequestError extends Error {
  constructor(kind, status = undefined, errorDetails = [], response = undefined, retryAfter = undefined) {
    super('Gemini request could not be completed.');
    this.name = 'GeminiRequestError';
    this.kind = kind;
    this.status = status;
    this.errorDetails = errorDetails;
    this.response = response;
    this.retryAfter = retryAfter;
  }
}

export function buildStudyRequest({ apiKey, model, prompt, studio = false, responseSchema = undefined, maxOutputTokens = 2048, thinkingLevel = undefined }, stream = false) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key || /[^\x21-\x7e]/.test(key)) throw new GeminiRequestError('KEY_FORMAT');
  const modelId = String(model || '').replace(/^models\//, '');
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(modelId)) throw new GeminiRequestError('MODEL_FORMAT', 404);
  const generationConfig = {
    temperature: 0.2,
    maxOutputTokens,
    ...(studio ? { responseMimeType: 'application/json' } : {}),
    ...(responseSchema ? { responseJsonSchema: responseSchema } : {}),
    ...(['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash'].includes(modelId)
      ? { thinkingConfig: { thinkingLevel: thinkingLevel ?? 'LOW' } }
      : {}),
  };
  const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:${method}`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
      cache: 'no-store',
      redirect: 'error',
    },
  };
}

function httpError(status, payload) {
  const details = Array.isArray(payload?.error?.details)
    ? payload.error.details.filter(detail => ['API_KEY_INVALID','API_KEY_EXPIRED','API_KEY_NOT_FOUND'].includes(detail?.reason)).map(detail => ({ reason: detail.reason }))
    : [];
  return new GeminiRequestError('HTTP', status, details);
}

export async function providerError(response) {
  const payload = await response.json().catch(() => null);
  return httpError(response.status, payload);
}

export async function generateStudyContent(options, fetcher = globalThis.fetch) {
  const request = buildStudyRequest(options);
  const signal = AbortSignal.timeout(45000);
  let response;
  try {
    response = await fetcher(request.url, { ...request.init, signal });
  } catch (error) {
    throw new GeminiRequestError(signal.aborted || ['AbortError', 'TimeoutError'].includes(error?.name) ? 'TIMEOUT' : 'NETWORK');
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (signal.aborted || ['AbortError','TimeoutError'].includes(error?.name)) throw new GeminiRequestError('TIMEOUT');
    if (response.ok) throw new GeminiRequestError('INVALID_RESPONSE');
  }
  if (!response.ok) throw httpError(response.status, payload);
  const candidate = payload?.candidates?.[0];
  const finish = candidate?.finishReason;
  if (payload?.promptFeedback?.blockReason || ['SAFETY','RECITATION','LANGUAGE','BLOCKLIST','PROHIBITED_CONTENT'].includes(finish))
    throw new GeminiRequestError('BLOCKED', undefined, [], { promptFeedback: { blockReason: 'BLOCKED' } });
  if (finish === 'MAX_TOKENS') throw new GeminiRequestError('OUTPUT_LIMIT');
  const text = Array.isArray(candidate?.content?.parts)
    ? candidate.content.parts.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join('')
    : '';
  if (!text.trim()) throw new GeminiRequestError('EMPTY_RESPONSE');
  return text;
}
