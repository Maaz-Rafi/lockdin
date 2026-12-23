/** Leitner boxes: each time you know a card, it comes back later. Days until the next look, per box. */
const DAYS = [0, 1, 3, 7, 16];

/** @returns {{ box: number; nextReviewAt: string }} */
export function reviewCard(box, knew, now = new Date()) {
  const next = knew ? Math.min(5, (Number(box) || 1) + 1) : 1;
  return { box: next, nextReviewAt: new Date(now.getTime() + DAYS[next - 1] * 86_400_000).toISOString() };
}

/**
 * Trims and checks cards coming from a browser or an AI reply.
 * @returns {Array<{ front: string; back: string }>}
 */
export function cleanCards(raw, max = 12) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const front = String(item?.front ?? '').trim().slice(0, 500);
    const back = String(item?.back ?? '').trim().slice(0, 1600);
    const key = front.toLowerCase();
    if (front.length < 2 || back.length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push({ front, back });
    if (out.length >= max) break;
  }
  return out;
}
