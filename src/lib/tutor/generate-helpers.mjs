import { cleanBeats, cleanShow, doubtKey, freshQuestion, MAX_BEATS, MAX_SAY, questionAt } from './lesson.mjs';

/**
 * Where a chapter is taught from. P professor's file, L premium notes, S short notes, E the Explain-the-PPT text.
 * @typedef {{ page: number, text: string, about?: string }} NotePage
 * @typedef {{ letter: 'P'|'L'|'S'|'E', title: string, category: string, version: string, tag?: string, pages: NotePage[] }} NoteSource
 * @typedef {{ text: string, from: string[], syllabus?: boolean, taught?: boolean }} Point
 */

const ORDER = ['P', 'E', 'L', 'S'];
const TAG = /^[PELS][a-z]?\d{1,3}$/i;
const TOPIC_BUDGET = 16000;
const line = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Every page gets its own name, also when a chapter has two files of the same kind: P3, then Pb3. */
export function tagSources(sources) {
  const seen = {};
  return [...sources]
    .sort((a, b) => ORDER.indexOf(a.letter) - ORDER.indexOf(b.letter))
    .map((source) => {
      const n = (seen[source.letter] = (seen[source.letter] ?? 0) + 1);
      return { ...source, tag: n === 1 ? source.letter : `${source.letter}${String.fromCharCode(96 + Math.min(n, 26))}` };
    });
}
const nameOf = (source, page) => `${source.tag ?? source.letter}${page.page}`;

/** The saved Explain-the-PPT text as pages, each one remembering the slide it explains. */
export function explanationPages(overview, sections, about) {
  const bySlide = new Map();
  const add = (slide, text) => {
    const clean = line(text, 3000);
    const n = Number(slide);
    const key = Number.isInteger(n) && n > 0 && n < 1000 ? n : 0;
    if (clean) bySlide.set(key, [...(bySlide.get(key) ?? []), clean]);
  };
  const each = (name) => (Array.isArray(sections?.[name]) ? sections[name] : []);
  add(0, overview);
  for (const item of each('walkthrough')) add(item?.pageNumber, `${item?.title ?? ''}: ${item?.summary ?? ''}${item?.keyConcept ? ` Key idea: ${item.keyConcept}` : ''}`);
  for (const item of each('keyTerms')) add(item?.pageNumber, `${item?.term ?? ''} means ${item?.definition ?? ''}`);
  for (const item of each('formulas')) add(item?.pageNumber, `${item?.name ?? ''}: ${item?.expression ?? ''} ${item?.note ?? ''}`);
  for (const item of each('workedExamples')) add(item?.pageNumber, `Worked example, ${item?.title ?? ''}: ${(Array.isArray(item?.steps) ? item.steps : []).join(' Then ')} ${item?.answer ? `Answer: ${item.answer}` : ''}`);
  for (const item of each('practiceQuestions')) add(item?.pageNumber, `Likely question: ${item?.question ?? ''} Answer: ${item?.answer ?? ''}`);
  for (const item of each('examFocus')) add(0, `Exam focus: ${item}`);
  for (const item of each('beyondNotes')) add(0, `Extra: ${item}`);
  return [...bySlide].sort(([a], [b]) => a - b)
    .map(([slide, parts], i) => ({ page: i + 1, text: parts.join('\n'), ...(slide && about ? { about: `${about}${slide}` } : {}) }));
}

/** Slides that are mostly a picture: the only ones that may be shown on the board. */
export function slideFacts(sources) {
  const professor = sources.find((source) => source.letter === 'P');
  const perPage = new Map();
  for (const page of professor?.pages ?? []) perPage.set(page.page, (perPage.get(page.page) ?? 0) + page.text.trim().length);
  return {
    visualPages: [...perPage].filter(([, length]) => length > 0 && length < 160).map(([page]) => page).slice(1, 13),
    professorVersion: professor?.version ?? null,
  };
}

/** All the notes in readable portions. Nothing is shortened, so nothing can be missed. */
export function sliceNotes(sources, size = 14000) {
  const slices = [];
  let text = '';
  const push = () => { if (text.trim()) slices.push(text.trim()); text = ''; };
  for (const source of sources) {
    push();
    for (const page of source.pages) {
      for (let at = 0; at < page.text.length; at += size - 200) {
        const piece = `[${nameOf(source, page)}]${page.about ? ` (explains ${page.about})` : ''} ${page.text.slice(at, at + size - 200)}\n`;
        if (text.length + piece.length > size) push();
        text += piece;
      }
    }
  }
  push();
  return slices;
}

export function parsePoints(data) {
  if (!Array.isArray(data?.points)) return null;
  return data.points
    .map((raw) => ({
      text: line(raw?.text, 260),
      from: [...new Set((Array.isArray(raw?.from) ? raw.from : [raw?.from]).map((tag) => String(tag ?? '').replace(/[[\]\s]/g, '')).filter((tag) => TAG.test(tag)))].slice(0, 8),
    }))
    .filter((point) => point.text.length > 3);
}

/** Joins the lists. Only the same words count as the same point; anything closer is for the planner to judge. */
export function mergePoints(lists) {
  const byKey = new Map();
  for (const point of lists.flat()) {
    const key = doubtKey(point.text).split(' ').sort().join(' ');
    const old = byKey.get(key);
    if (old) {
      old.from = [...new Set([...old.from, ...point.from])].slice(0, 12);
      if (point.syllabus) old.syllabus = true;
    } else byKey.set(key, { ...point });
  }
  return [...byKey.values()];
}

/** Pages with real text that no point came from. They get a second look. */
export function unusedPages(sources, points) {
  const used = new Set(points.flatMap((point) => point.from.map((tag) => tag.toLowerCase())));
  return sources
    .map((source) => ({
      ...source,
      pages: source.pages.filter((page) => page.text.trim().length >= 80 && !used.has(nameOf(source, page).toLowerCase()) && !(page.about && used.has(page.about.toLowerCase()))),
    }))
    .filter((source) => source.pages.length);
}

export const topicTarget = (points) => Math.min(32, Math.max(4, Math.round(points / 5)));

const MAX_POINTS = 8;
/**
 * Turns the planner's answer into topics that together hold every single point. Points the planner forgot
 * go to the topic that holds their neighbours, so a point can never be lost here.
 */
export function parseTopics(data, points) {
  const home = new Map();
  for (const group of Array.isArray(data?.same) ? data.same : []) {
    const [keep, ...rest] = (Array.isArray(group) ? group : []).map((n) => Number(n) - 1).filter((n) => points[n]);
    for (const n of rest) if (keep !== undefined && n !== keep && !home.has(n) && !home.has(keep)) home.set(n, keep);
  }
  const merged = points.map((point) => ({ ...point }));
  for (const [n, keep] of home) {
    merged[keep].from = [...new Set([...merged[keep].from, ...merged[n].from])].slice(0, 12);
    if (merged[n].syllabus) merged[keep].syllabus = true;
  }
  const topics = [];
  const where = new Map();
  for (const raw of Array.isArray(data?.topics) ? data.topics : []) {
    const title = line(raw?.title, 120);
    const own = [...new Set((Array.isArray(raw?.points) ? raw.points : []).map((n) => Number(n) - 1))].filter((n) => points[n] && !home.has(n) && !where.has(n));
    if (!title || !own.length || topics.some((topic) => topic.title.toLowerCase() === title.toLowerCase())) continue;
    for (const n of own) where.set(n, topics.length);
    topics.push({ title, points: own });
  }
  if (topics.length < 2) return null;
  // A plan that forgot most of the chapter is not a plan. Ask again.
  const wanted = points.length - home.size;
  if (where.size < wanted * 0.6) return null;
  points.forEach((_, n) => {
    if (home.has(n) || where.has(n)) return;
    let best = 0;
    let gap = Infinity;
    for (const [m, topic] of where) if (Math.abs(m - n) < gap) [best, gap] = [topic, Math.abs(m - n)];
    topics[best].points.push(n);
  });
  const out = [];
  for (const topic of topics) {
    const own = topic.points.map((n) => merged[n]);
    const parts = topics.length + out.length > 60 ? 1 : Math.ceil(own.length / MAX_POINTS);
    const size = Math.ceil(own.length / parts);
    for (let i = 0; i < parts; i++) out.push({ title: i ? `${topic.title}, part ${i + 1}` : topic.title, points: own.slice(i * size, (i + 1) * size) });
  }
  // The database holds 40 topics a chapter. Past that the smallest neighbours share one.
  while (out.length > 40) {
    let at = 0;
    for (let i = 1; i < out.length - 1; i++) if (out[i].points.length + out[i + 1].points.length < out[at].points.length + out[at + 1].points.length) at = i;
    out.splice(at, 2, { title: `${out[at].title} and more`.slice(0, 120), points: [...out[at].points, ...out[at + 1].points] });
  }
  return out;
}

/** The pages a topic needs. Pages its points came from always get in, then others that talk about the same thing. */
export function notesForTopic(sources, topic) {
  const wanted = new Set((topic.points ?? []).flatMap((point) => point.from).concat(topic.pages ?? []).map((tag) => tag.toLowerCase()));
  const covers = topic.points?.map((point) => point.text) ?? topic.covers ?? [];
  const words = [...new Set(`${topic.title} ${covers.join(' ')}`.toLowerCase().match(/[a-z]{4,}/g) ?? [])];
  const pieces = sources.flatMap((source, order) =>
    source.pages.map((page, i) => {
      const lower = page.text.toLowerCase();
      const cited = wanted.has(nameOf(source, page).toLowerCase()) || Boolean(page.about && wanted.has(page.about.toLowerCase()));
      return { source, order, i, page, cited, score: words.filter((word) => lower.includes(word)).length / Math.max(1, words.length) };
    }),
  );
  const cited = pieces.filter((piece) => piece.cited);
  const total = cited.reduce((sum, piece) => sum + piece.page.text.length, 0);
  const share = Math.min(1, TOPIC_BUDGET / Math.max(1, total));
  const chosen = cited.map((piece) => ({ ...piece, text: piece.page.text.slice(0, Math.max(200, Math.floor(piece.page.text.length * share))) }));
  let used = chosen.reduce((sum, piece) => sum + piece.text.length, 0);
  for (const piece of pieces.filter((item) => !item.cited && item.score >= 0.25).sort((a, b) => b.score - a.score)) {
    const room = TOPIC_BUDGET - used;
    if (room < 200) break;
    chosen.push({ ...piece, text: piece.page.text.slice(0, room) });
    used += Math.min(piece.page.text.length, room);
  }
  return chosen
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map((piece) => `[${nameOf(piece.source, piece.page)}] ${piece.text}`)
    .join('\n');
}

/** How badly a topic needs the web. 0 means the uploaded material explains it well enough. */
export function webNeed(points, notes) {
  if (!points.length) return 0;
  const alone = points.filter((point) => !point.from.length).length;
  const thin = 1 - notes.length / (points.length * 650);
  return Math.max(alone ? 1 + alone : 0, thin > 0 ? thin : 0);
}

/** Subjects where a written answer is a calculation, so typing it out in words makes no sense. */
export const isMaths = (...names) => /\b(?:math\w*|statistic\w*|quantitative|calculus|algebra|numerical|arithmetic)\b/i.test(names.join(' '));

/** Puts the writer's questions on the lesson. Null when there are not enough good ones. */
export function addQuestions(lesson, raw, { written = true, random = Math.random } = {}) {
  const fresh = (items, max) => (Array.isArray(items) ? items : []).map((item) => freshQuestion(item, random)).filter(Boolean).slice(0, max);
  const quiz = fresh(raw?.quiz, 5);
  if (quiz.length < 3) return null;
  const beats = lesson.beats.map((beat) => ({ ...beat }));
  const last = beats.length - 3;
  let free = 3;
  for (const item of (Array.isArray(raw?.checks) ? raw.checks : []).slice().sort((a, b) => Number(a?.after) - Number(b?.after))) {
    const question = freshQuestion(item, random);
    const at = Math.max(free, Math.min(last, Number.isInteger(item?.after) ? item.after : free));
    if (!question || at > last) continue;
    beats[at].check = question;
    free = at + 3;
  }
  return { ...lesson, warm: fresh(raw?.warm, 2), beats, quiz, ...(written && Array.isArray(raw?.write) ? { write: raw.write.slice(0, 1) } : {}) };
}

/** Adds lines for points the first draft skipped. Circles keep pointing at the line they were drawn for. */
export function insertBeats(lesson, parts) {
  const extra = new Map();
  const taught = [];
  for (const part of Array.isArray(parts) ? parts : []) {
    const beats = cleanBeats(part?.beats, 4).map(({ say, mood, show }) => ({ say, mood, ...(show ? { show } : {}) })).filter((beat) => beat.show?.t !== 'title');
    if (!beats.length) continue;
    // Never after the last two lines: those are the recap and the exam line.
    const at = Math.max(1, Math.min(lesson.beats.length - 3, Number.isInteger(part.after) ? part.after : lesson.beats.length - 3));
    extra.set(at, [...(extra.get(at) ?? []), { beats, point: Number(part.point) }]);
  }
  const moved = [];
  const beats = [];
  lesson.beats.forEach((beat, i) => {
    moved[i] = beats.length;
    beats.push(beat.point ? { ...beat, point: { ...beat.point, beat: moved[beat.point.beat] ?? beat.point.beat } } : beat);
    for (const part of extra.get(i) ?? []) {
      if (beats.length + part.beats.length + (lesson.beats.length - i - 1) > MAX_BEATS) continue;
      beats.push(...part.beats);
      if (Number.isInteger(part.point)) taught.push(part.point);
    }
  });
  return { lesson: { ...lesson, beats }, taught };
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
  for (const fix of fixes.slice(0, 30)) {
    const [, kind, n] = /^([bqwcs])(\d{1,2})$/.exec(String(fix?.where ?? '')) ?? [];
    if (!kind) continue;
    if (kind === 'b') {
      const beat = next.beats[Number(n)];
      if (beat && fix.field === 'say' && typeof fix.value === 'string') beat.say = fix.value;
      if (beat && fix.field === 'show') {
        const show = cleanShow(fix.value);
        if (show) beat.show = show;
      }
    } else if (kind === 's') {
      const item = next.write?.[Number(n)];
      if (item && ['q', 'model'].includes(fix.field) && typeof fix.value === 'string') item[fix.field] = fix.value;
      if (item && fix.field === 'points' && Array.isArray(fix.value) && fix.value.length) item.points = fix.value;
    } else {
      const item = questionAt(next, `${kind}${n}`);
      if (!item) continue;
      if (['q', 'right'].includes(fix.field) && typeof fix.value === 'string') item[fix.field] = fix.value;
      if (fix.field === 'options' && Array.isArray(fix.value) && fix.value.length === item.options.length) item.options = fix.value;
      if (fix.field === 'answer' && Number.isInteger(fix.value)) item.answer = fix.value;
      if (fix.field === 'wrong') item.wrong = typeof fix.value === 'string' ? { ...item.wrong, say: fix.value } : (fix.value ?? item.wrong);
    }
  }
  return next;
}
