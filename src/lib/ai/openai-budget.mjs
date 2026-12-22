/** Fetched pages are added to the prompt by the provider, so a web search needs head-room. */
const WEB_SEARCH_ALLOWANCE = 16000;

/**
 * Upper estimate of input tokens. It must never fall below real usage: the ledger pauses AI for
 * everyone when a call costs more than was reserved. Two bytes per token is above what English,
 * LaTeX and digits really use.
 * @param {string} body
 */
export function estimateReserveInput(body, webSearch = false) {
  return Math.ceil(Buffer.byteLength(String(body || ''), 'utf8') / 2) + 384 + (webSearch ? WEB_SEARCH_ALLOWANCE : 0);
}

/** Shrinks the answer length until the call fits its cost ceiling; null when it can't get smaller. */
export function nextOutputReservation(output) {
  const next = Math.floor(Number(output) * 0.75);
  return next >= 900 ? next : null;
}

/**
 * The ledger returns one code for "allowance used up" and "too many calls this second".
 * With real allowance left it's the second, which is worth a short wait.
 * @param {{ spentInr?: number; spendCapInr?: number } | null | undefined} usage
 */
export function isTransientBudgetBlock(usage) {
  const cap = Number(usage?.spendCapInr);
  const spent = Number(usage?.spentInr);
  if (!Number.isFinite(cap) || !Number.isFinite(spent)) return false;
  return cap - spent > 0.5;
}
