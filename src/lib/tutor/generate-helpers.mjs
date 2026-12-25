import { cleanShow, MAX_SAY } from './lesson.mjs';

/** @typedef {{ letter: 'P'|'L'|'S', title: string, category: string, version: string, pages: Array<{ page: number, text: string }> }} NoteSource */

const NAMES = { P: "PROFESSOR'S NOTES", L: 'LOCKD.IN PREMIUM NOTES', S: 'SHORT NOTES' };
const BUDGET = 60000;
const TOPIC_BUDGET = 9000;

/** Joins one, two or three sources. The professor's file gets the most room when they do not all fit. */
export function buildNotes(sources) {
  const weight = { P: 3, L: 2, S: 1.5 };
  const size = (source) => source.pages.reduce((sum, page) => sum + page.text.length, 0);
  const total = sources.reduce((sum, source) => sum + size(source), 0);
  const weights = sources.reduce((sum, source) => sum + weight[source.letter], 0) || 1;
  const parts = sources.map((source) => {
    const room = total <= BUDGET ? Infinity : Math.floor((BUDGET * weight[source.letter]) / weights);
    const share = room / Math.max(1, size(source));
    const body = source.pages
      .map((page) => `[${source.letter}${page.page}] ${share >= 1 ? page.text : page.text.slice(0, Math.max(120, Math.floor(page.text.length * share)))}`)
      .join('\n');
    return `=== ${NAMES[source.letter]}: ${source.title} ===\n${body}`;
  });
  const professor = sources.find((source) => source.letter === 'P');
  const perPage = new Map();
  for (const page of professor?.pages ?? []) perPage.set(page.page, (perPage.get(page.page) ?? 0) + page.text.trim().length);
  const visualPages = [...perPage].filter(([, length]) => length > 0 && length < 160).map(([page]) => page).slice(1, 9);
  return {
    text: parts.join('\n\n'),
    maxTopics: Math.min(14, Math.max(4, Math.round(Math.min(total, BUDGET) / 1000))),
    visualPages,
    professorVersion: professor?.version ?? null,
  };
}

export function parsePlan(data, max = 14) {
  const seen = new Set();
  const topics = [];
  for (const raw of Array.isArray(data?.topics) ? data.topics : []) {
    const title = String(raw?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    topics.push({
      title,
      covers: (Array.isArray(raw.covers) ? raw.covers : []).map((item) => String(item).trim().slice(0, 240)).filter(Boolean).slice(0, 8),
      pages: (Array.isArray(raw.pages) ? raw.pages : []).map((item) => String(item).trim().toUpperCase()).filter((item) => /^[PLS]\d{1,3}$/.test(item)).slice(0, 24),
    });
  }
  return topics.length >= 2 ? topics.slice(0, max) : null;
}

/** Only the pages a topic needs, so each writing call stays small and cheap. */
export function notesForTopic(sources, topic) {
  const wanted = new Set(topic.pages);
  const words = [...new Set(`${topic.title} ${topic.covers.join(' ')}`.toLowerCase().match(/[a-z]{4,}/g) ?? [])];
  const pieces = sources.flatMap((source, order) =>
    source.pages.map((page, i) => {
      const lower = page.text.toLowerCase();
      const hits = words.filter((word) => lower.includes(word)).length / Math.max(1, words.length);
      return { source, order, i, page, score: (wanted.has(`${source.letter}${page.page}`) ? 2 : 0) + hits };
    }),
  );
  const chosen = [];
  let used = 0;
  for (const piece of pieces.filter((item) => item.score >= 0.25).sort((a, b) => b.score - a.score)) {
    const room = TOPIC_BUDGET - used;
    if (room < 200) break;
    chosen.push({ ...piece, text: piece.page.text.slice(0, room) });
    used += Math.min(piece.page.text.length, room);
  }
  if (!chosen.length) return buildNotes(sources).text.slice(0, TOPIC_BUDGET);
  return chosen
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map((piece) => `[${piece.source.letter}${piece.page.page}] ${piece.text}`)
    .join('\n');
}

const numbers = (text) => (String(text).match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[.,]+$/, '')).sort().join('|');
const names = (text) => String(text).match(/(?<=[a-z,;] )[A-Z][a-zA-Z]+/g) ?? [];

/** Takes a funnier version of a line only when every number, name and key word of the original survived. */
export function applyPunch(lesson, lines) {
  const beats = lesson.beats.map((beat) => ({ ...beat }));
  for (const line of lines) {
    const beat = beats[Number(line?.n)];
    const say = String(line?.say ?? '').replace(/\s+/g, ' ').trim();
    if (!beat || say.length < 12 || say.length > Math.min(MAX_SAY, beat.say.length * 1.35 + 20)) continue;
    if (numbers(say) !== numbers(beat.say)) continue;
    const lower = say.toLowerCase();
    if (names(beat.say).some((name) => !new RegExp(`\\b${name}\\b`, 'i').test(say))) continue;
    const show = beat.show ? JSON.stringify(beat.show) : '';
    const keys = [...show.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1].toLowerCase());
    if (beat.show?.t === 'define') keys.push(beat.show.term.toLowerCase());
    if (keys.some((key) => beat.say.toLowerCase().includes(key) && !lower.includes(key))) continue;
    beat.say = say;
  }
  return { ...lesson, beats };
}

export function applyFixes(lesson, fixes) {
  const next = structuredClone(lesson);
  for (const fix of fixes.slice(0, 20)) {
    const [, kind, n] = /^([bq])(\d{1,2})$/.exec(String(fix?.where ?? '')) ?? [];
    if (!kind) continue;
    if (kind === 'b') {
      const beat = next.beats[Number(n)];
      if (beat && fix.field === 'say' && typeof fix.value === 'string') beat.say = fix.value;
      if (beat && fix.field === 'show') {
        const show = cleanShow(fix.value);
        if (show) beat.show = show;
      }
    } else {
      const item = next.quiz[Number(n)];
      if (!item) continue;
      if (['q', 'right'].includes(fix.field) && typeof fix.value === 'string') item[fix.field] = fix.value;
      if (fix.field === 'options' && Array.isArray(fix.value)) item.options = fix.value;
      if (fix.field === 'answer' && Number.isInteger(fix.value)) item.answer = fix.value;
      if (fix.field === 'wrong') item.wrong = typeof fix.value === 'string' ? { ...item.wrong, say: fix.value } : (fix.value ?? item.wrong);
    }
  }
  return next;
}
