// Called only by the server-authorized companion. No secrets are read at module scope.
export class GeminiRequestError extends Error {
  constructor(kind, status = undefined, errorDetails = [], response = undefined) {
    super('Gemini request could not be completed.');
    this.name = 'GeminiRequestError';
    this.kind = kind;
    this.status = status;
    this.errorDetails = errorDetails;
    this.response = response;
  }
}

export async function generateStudyContent({ apiKey, model, prompt, studio = false }, fetcher = globalThis.fetch) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key || /[^\x21-\x7e]/.test(key)) throw new GeminiRequestError('KEY_FORMAT');
  const modelId = String(model || '').replace(/^models\//, '');
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(modelId)) throw new GeminiRequestError('MODEL_FORMAT', 404);
  const generationConfig = {
    temperature: 0.2,
    maxOutputTokens: 2048,
    ...(studio ? { responseMimeType: 'application/json' } : {}),
    ...(['gemini-3.8-flash', 'gemini-3.6-flash'].includes(modelId)
      ? { thinkingConfig: { thinkingLevel: 'LOW' } }
      : {}),
  };
  const signal = AbortSignal.timeout(45000);
  let response;
  try {
    response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
      signal,
      cache: 'no-store',
      redirect: 'error',
    });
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
  if (!response.ok) {
    // Retain status and reason codes only. Provider messages/metadata can contain secrets.
    const details = Array.isArray(payload?.error?.details)
      ? payload.error.details.filter(detail => ['API_KEY_INVALID','API_KEY_EXPIRED','API_KEY_NOT_FOUND'].includes(detail?.reason)).map(detail => ({ reason: detail.reason }))
      : [];
    throw new GeminiRequestError('HTTP', response.status, details);
  }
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
