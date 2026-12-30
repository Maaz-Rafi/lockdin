/**
 * A lesson is a few small bites, each with one idea and a tiny check.
 * One model reply holds the whole lesson, so moving to the next bite is instant and costs nothing.
 *
 * @typedef {{ question: string; options: string[]; correctIndex: number; why: string }} BiteCheck
 * @typedef {{ title: string; body: string; check: BiteCheck | null }} LessonBite
 */
export const BITE_FORMAT = `OUTPUT FORMAT (follow exactly, plain Markdown, no JSON):
=== BITE: short title
The teaching text for this bite.
CHECK: one quick multiple-choice question about this bite
A) option
B) option
C) option
ANSWER: B
WHY: two or three sentences saying why it is right and why the others are not
=== BITE: next title
...`;

const LETTERS = ['A', 'B', 'C', 'D'];

/** @returns {{ body: string; check: BiteCheck | null }} */
function splitCheck(raw) {
  const at = raw.search(/^\s*\**CHECK\s*:\**/im);
  if (at < 0) return { body: raw.trim(), check: null };
  const body = raw.slice(0, at).trim();
  const tail = raw.slice(at);
  const question = tail.match(/^\s*\**CHECK\s*:\**\s*([\s\S]*?)(?=^\s*\**[A-D][).:])/im)?.[1]?.trim() ?? '';
  const options = LETTERS.map(
    (letter) => tail.match(new RegExp(`^\\s*\\**${letter}[).:]\\**\\s*(.+)$`, 'm'))?.[1]?.trim() ?? '',
  );
  const count = options.findIndex((o) => !o);
  const usable = count < 0 ? options : options.slice(0, count);
  const answer = tail.match(/^\s*\**ANSWER\s*:\**\s*\**\(?([A-D])/im)?.[1]?.toUpperCase() ?? '';
  const correctIndex = LETTERS.indexOf(answer);
  const why = tail.match(/^\s*\**WHY\s*:\**\s*([\s\S]+)$/im)?.[1]?.trim() ?? '';
  const valid = question && usable.length >= 2 && correctIndex >= 0 && correctIndex < usable.length;
  return { body, check: valid ? { question, options: usable, correctIndex, why } : null };
}

/**
 * @param {string} raw
 * @param {string} fallbackTitle
 * @returns {LessonBite[]}
 */
export function parseLessonBites(raw, fallbackTitle = 'The idea', max = 10) {
  const text = String(raw || '').replace(/\r/g, '').trim();
  if (!text) return [];
  const pieces = text.split(/^\s*={2,}\s*BITE\s*(?:\d+)?\s*:\s*/im);
  const sections = pieces.length > 1 ? pieces.slice(1) : [`${fallbackTitle}\n${text}`];
  const bites = [];
  for (const section of sections) {
    const nl = section.indexOf('\n');
    const title = (nl < 0 ? section : section.slice(0, nl)).replace(/[*=#]+/g, '').trim();
    const { body, check } = splitCheck(nl < 0 ? '' : section.slice(nl + 1));
    if (body.length < 20) continue;
    bites.push({ title: title.slice(0, 90) || fallbackTitle, body, check });
    if (bites.length >= max) break;
  }
  return bites;
}

/**
 * Used when AI is off or the allowance is spent: small bites straight from the course notes.
 * @param {{ topicTitle: string; description?: string; passages?: string[] }} input
 * @returns {LessonBite[]}
 */
export function bitesFromNotes({ topicTitle, description = '', passages = [] }) {
  const terms = topicTitle.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  const seen = new Set();
  const scored = [];
  passages.forEach((passage, order) => {
    const source = String(passage).match(/^(?:Source \((.+?)\):|\[Approved Official Guide — (.+?)\]|\[(Lockie's whiteboard lesson: .+?)\])/);
    const clean = String(passage)
      .replace(/^(?:Source \(.+?\):|\[Approved Official Guide — .+?\]|\[Lockie's whiteboard lesson: .+?\])\s*/, '')
      .replace(/\s*\n\s*(?=[a-z(])/g, ' ');
    for (const part of clean.split(/\n+/)) {
      const text = part.trim();
      if (text.length < 45 || seen.has(text)) continue;
      seen.add(text);
      const lower = text.toLowerCase();
      const hits = terms.filter((t) => lower.includes(t)).length;
      scored.push({ text, hits, order, label: source?.[1] || source?.[2] || source?.[3] || '' });
    }
  });
  const best = scored.sort((a, b) => b.hits - a.hits || a.order - b.order).slice(0, 6);
  /** @type {LessonBite[]} */
  const bites = [];
  if (description.trim().length > 20) bites.push({ title: 'The short version', body: description.trim(), check: null });
  for (let i = 0; i < best.length; i += 2) {
    const pair = best.slice(i, i + 2);
    const label = pair[0].label ? `\n\n*From ${pair[0].label}*` : '';
    bites.push({
      title: i === 0 ? 'What your notes say' : 'More from your notes',
      body: `${pair.map((p) => `- ${p.text.slice(0, 420)}`).join('\n')}${label}`,
      check: null,
    });
  }
  return bites.slice(0, 4);
}

/**
 * Everything the student did not mark as known, in teaching order.
 * @template {{ id: string }} T
 * @param {{ items: T[]; ratings: Record<string, string> }} clarify
 */
export function weakItems(clarify) {
  return clarify.items.filter((item) => clarify.ratings[item.id] !== 'got_it');
}

export const RESCUE_STEPS = ['simpler', 'example', 'picture', 'video', 'trick', 'flashcards'];

/** The next kind of help to try, never repeating one until all were used. */
export function nextRescueStep(used = []) {
  const tried = new Set(used.slice(-(RESCUE_STEPS.length)));
  return RESCUE_STEPS.find((step) => !tried.has(step)) ?? RESCUE_STEPS[used.length % RESCUE_STEPS.length];
}

/**
 * Scores a mixed quiz per topic, so one strong topic can't hide a weak one.
 * @param {Array<{ topicId: string; title: string; correct: boolean; points?: number }>} results
 */
export function scoreByTopic(results = []) {
  /** @type {Map<string, { topicId: string; title: string; correct: number; total: number }>} */
  const map = new Map();
  for (const r of results) {
    if (!r?.topicId) continue;
    const row = map.get(r.topicId) ?? { topicId: r.topicId, title: r.title || '', correct: 0, total: 0 };
    row.total += 1;
    row.correct += r.points ?? (r.correct ? 1 : 0);
    map.set(r.topicId, row);
  }
  return [...map.values()].map((row) => ({ ...row, scorePct: Math.round((row.correct * 100) / row.total) }));
}
