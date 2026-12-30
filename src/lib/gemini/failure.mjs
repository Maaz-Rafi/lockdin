// Never return/log a provider exception's message: SDK errors can embed credentials.
export function geminiFailure(error) {
  const status = Number(error?.status);
  const reasons = Array.isArray(error?.errorDetails)
    ? error.errorDetails.map(detail => detail?.reason)
    : [];
  const result = (httpStatus, code, message) => ({ httpStatus, code, message,
    providerStatus: [400,401,403,404,408,429,500,502,503,504].includes(status) ? status : null });
  if (error?.kind === 'KEY_FORMAT')
    return result(503, 'AI_KEY_FORMAT_INVALID', 'The Gemini key in Vercel contains missing or invalid characters. The administrator should paste only the key value and redeploy.');
  if (error?.kind === 'NETWORK')
    return result(503, 'AI_NETWORK_ERROR', 'The server could not connect to Gemini. Please retry shortly; the administrator can check provider connectivity.');
  if (error?.kind === 'INVALID_RESPONSE')
    return result(503, 'AI_RESPONSE_INVALID', 'Gemini returned an unreadable response. Please retry shortly.');
  if (error?.kind === 'OUTPUT_LIMIT')
    return result(422, 'AI_OUTPUT_LIMIT', 'This answer was longer than Gemini could finish. Ask about one part at a time, or for fewer study items.');
  if (error?.kind === 'EMPTY_RESPONSE')
    return result(503, 'AI_EMPTY_RESPONSE', 'Gemini returned no answer. Please ask again.');
  if (reasons.some(reason => ['API_KEY_INVALID','API_KEY_EXPIRED','API_KEY_NOT_FOUND'].includes(reason)) || status === 401)
    return result(503, 'AI_KEY_REJECTED', 'Gemini rejected the configured API key. The administrator must check the key in Vercel and redeploy.');
  if (status === 429)
    return result(429, 'AI_QUOTA_EXCEEDED', 'Gemini quota is exhausted or requests are rate-limited. Check this key’s Google AI Studio quota and billing, or retry after the quota resets.');
  if (status === 403)
    return result(503, 'AI_ACCESS_DENIED', 'Gemini denied access for the configured Google project. The administrator should check API-key restrictions, API access, region availability, and billing.');
  if (status === 404)
    return result(503, 'AI_MODEL_UNAVAILABLE', 'The configured Gemini model is unavailable to this Google project. The administrator must check GEMINI_MODEL and redeploy.');
  if (error?.kind === 'TIMEOUT' || error?.name === 'AbortError' || error?.name === 'TimeoutError' || [408,504].includes(status)
      || (typeof error?.message === 'string' && error.message.includes('Request aborted when fetching')))
    return result(504, 'AI_TIMEOUT', 'Gemini did not finish within the response time limit. Retry this request.');
  if (error?.response?.promptFeedback?.blockReason || error?.response?.candidates?.some(candidate => ['SAFETY','RECITATION','BLOCKLIST','PROHIBITED_CONTENT'].includes(candidate.finishReason)))
    return result(422, 'AI_RESPONSE_BLOCKED', 'Gemini could not answer this request under its content rules. Rephrase your study question.');
  if (status === 400)
    return result(503, 'AI_REQUEST_REJECTED', 'Gemini rejected the request configuration. The administrator should check the API key and configured model.');
  return result(503, 'AI_PROVIDER_UNAVAILABLE', 'Gemini is temporarily unavailable. Please retry shortly.');
}
