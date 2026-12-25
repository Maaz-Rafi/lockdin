import { SKETCH_NAMES } from './icons.mjs';

/**
 * What one AI Tutor topic looks like. A lesson is only text: Lockie says `say` and writes `show` at the
 * same time. Everything here is pure, so the server, the browser and the tests share one definition.
 *
 * lesson = { beats: [{ say, mood, show?, point? }], quiz: [{ q, options, answer, right, wrong: { say, show? } }] }
 */

export const MOODS = ['talking', 'pointing', 'hyped', 'thinking', 'smirk', 'concerned', 'happy', 'thumbsup'];
export const MAX_BEATS = 16;
export const MAX_SAY = 340;

const str = (value, max) => {
  const text = String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return (stop > max * 0.5 ? cut.slice(0, stop + 1) : cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6))).trim();
};
const list = (value, max, length) =>
  (Array.isArray(value) ? value : []).map((item) => str(item, length)).filter(Boolean).slice(0, max);
const icon = (value) => (SKETCH_NAMES.includes(String(value)) ? String(value) : 'idea');

/** Turns whatever a model or an editor sent into one safe board element, or null. */
export function cleanShow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  switch (raw.t) {
    case 'title':
    case 'note':
    case 'exam': {
      const text = str(raw.text, raw.t === 'title' ? 70 : 260);
      return text ? { t: raw.t, text } : null;
    }
    case 'list':
    case 'steps': {
      const items = list(raw.items, raw.t === 'list' ? 6 : 5, 120);
      return items.length ? { t: raw.t, title: str(raw.title, 70), items } : null;
    }
    case 'define': {
      const term = str(raw.term, 60);
      const meaning = str(raw.meaning, 240);
      return term && meaning ? { t: 'define', term, meaning } : null;
    }
    case 'formula': {
      const text = str(raw.text, 200);
      return text ? { t: 'formula', text, meaning: str(raw.meaning, 160) } : null;
    }
    case 'table': {
      const head = list(raw.head, 4, 50);
      if (head.length < 2) return null;
      const rows = (Array.isArray(raw.rows) ? raw.rows : [])
        .filter(Array.isArray)
        .slice(0, 6)
        .map((row) => head.map((_, i) => str(row[i], 110)));
      return rows.length ? { t: 'table', title: str(raw.title, 70), head, rows } : null;
    }
    case 'sketch': {
      const items = (Array.isArray(raw.items) ? raw.items : [])
        .slice(0, 4)
        .map((item) => ({ icon: icon(item?.icon), label: str(item?.label, 60) }))
        .filter((item) => item.label);
      const link = ['arrow', 'vs', 'plus', 'none'].includes(raw.link) ? raw.link : 'none';
      return items.length ? { t: 'sketch', title: str(raw.title, 70), items, link } : null;
    }
    case 'picture': {
      const prompt = str(raw.prompt, 500);
      const caption = str(raw.caption, 90);
      if (!prompt && !raw.id) return null;
      const id = /^[a-f0-9-]{36}$/.test(String(raw.id ?? '')) ? String(raw.id) : undefined;
      return { t: 'picture', prompt, caption, icon: icon(raw.icon), ...(id ? { id } : {}) };
    }
    case 'slide': {
      const page = Number(raw.page);
      const version = String(raw.version ?? '');
      if (!Number.isInteger(page) || page < 1 || page > 300) return null;
      return {
        t: 'slide', page, caption: str(raw.caption, 90), icon: icon(raw.icon),
        ...(/^[0-9a-f-]{36}$/i.test(version) ? { version } : {}),
      };
    }
    default:
      return null;
  }
}

function cleanBeat(raw, index) {
  const say = str(raw?.say, MAX_SAY);
  if (!say) return null;
  const show = cleanShow(raw.show);
  const at = Number(raw?.point?.beat);
  const point = Number.isInteger(at) && at >= 0 && at < index
    ? { beat: at, style: raw.point.style === 'underline' ? 'underline' : 'circle' }
    : null;
  return { say, mood: MOODS.includes(raw.mood) ? raw.mood : 'talking', ...(show ? { show } : {}), ...(point ? { point } : {}) };
}

export function cleanBeats(raw, max = MAX_BEATS) {
  const out = [];
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, max)) {
    const beat = cleanBeat(item, out.length);
    if (beat) out.push(beat);
  }
  return out;
}

function cleanQuestion(raw) {
  const q = str(raw?.q, 260);
  const answer = Number(raw?.answer);
  const options = list(raw?.options, 4, 120);
  const raws = Array.isArray(raw?.options) ? raw.options.length : 0;
  if (!q || options.length < 2 || options.length !== Math.min(raws, 4)) return null;
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return null;
  const wrong = { say: str(raw?.wrong?.say, MAX_SAY) || `The answer is ${options[answer]}.` };
  const show = cleanShow(raw?.wrong?.show);
  return {
    q, options, answer,
    right: str(raw?.right, 220) || 'Yes. Exactly that.',
    wrong: show ? { ...wrong, show } : wrong,
  };
}

/** Full check of a topic. Returns null when it is too thin to teach from. */
export function cleanLesson(raw) {
  const beats = cleanBeats(raw?.beats);
  const quiz = (Array.isArray(raw?.quiz) ? raw.quiz : []).map(cleanQuestion).filter(Boolean).slice(0, 4);
  if (beats.length < 3 || !quiz.length) return null;
  if (!beats.some((beat) => beat.show)) return null;
  return { beats, quiz };
}

/** Lines that never change, so each one is voiced exactly once for the whole site. */
export const FIXED_LINES = {
  think0: 'Ooh, good question. Hold on, let me grab my marker.',
  think1: 'Okay wait, I like this one. Give me a second.',
  think2: 'Say less. Let me write this down for you.',
  retry: 'Okay, same question, round two. You have got this.',
  quiz: 'Pop quiz time. Do not run away, it is tiny.',
  perfect: 'Full marks. Actually insane. Somebody frame this student.',
  passed: 'Okay, we got there, and that is what counts. Proud of you.',
  back: 'Back to the lesson. Where were we?',
  chapter: 'Chapter finished! You just did what half your batch is still planning to do.',
};

/**
 * The words behind a voice reference. The browser only ever sends a reference, never text,
 * so nobody can use the voice to say something else.
 */
export function lineText(content, ref) {
  const [, kind, n, part] = /^([bqd])(\d{1,2})([rw])?$/.exec(String(ref)) ?? [];
  if (!kind) return null;
  const i = Number(n);
  if (kind === 'b' || kind === 'd') return part ? null : (content?.beats?.[i]?.say ?? null);
  const item = content?.quiz?.[i];
  if (!item) return null;
  if (part === 'r') return item.right;
  if (part === 'w') return item.wrong.say;
  return item.q;
}

const SPOKEN = [
  [/₹\s?([\d,.]*\d)\s*(crore|lakh|k|thousand)?/gi, (_, n, unit) => `${n} ${unit ? `${unit === 'k' ? 'thousand' : unit} ` : ''}rupees`],
  [/\bRs\.?\s?([\d,.]*\d)/gi, '$1 rupees'],
  [/(\d)\s?%/g, '$1 percent'],
  [/\be\.g\.,?/gi, 'for example,'],
  [/\bi\.e\.,?/gi, 'that is,'],
  [/\bvs\.?(?=\s)/gi, 'versus'],
  [/\s?&\s?/g, ' and '],
  [/\s?(?:→|->|=>)\s?/g, ' to '],
  [/\s=\s/g, ' equals '],
];

/** Same meaning, but written the way a voice should read it: no emojis, stars or symbols. */
export function speakable(text) {
  let out = String(text ?? '').replace(/[*_`#~]+/g, '').replace(/\$+/g, '');
  for (const [from, to] of SPOKEN) out = out.replace(from, to);
  return out
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const FILLER = new Set(
  ('a an the is are was were be been do does did can could would should will shall may might i me my we us our you your u ' +
    'it its this that these those of in on at to for from by with and or so if then than as about into please pls plz ' +
    'tell explain explaining explained describe give say mean means meaning what whats which who whom hey hi hello bro lockie sir ' +
    'just like really actually exactly basically simply again also there here have has had get got ok okay kindly want know understand')
    .split(' '),
);
const stem = (word) =>
  word.length > 5 && word.endsWith('ies') ? `${word.slice(0, -3)}y`
    : word.length > 4 && /[^su]s$/.test(word) ? word.slice(0, -1)
      : word;

/**
 * Two doubts with the same key ask the same thing in different filler words. Question words that
 * change the meaning (why, how, when, not) stay in, and so do the subject words and their order, so
 * "patrilocal" is never answered with "matrilocal", nor "does A cause B" with "does B cause A".
 */
export function doubtKey(question) {
  const words = String(question ?? '')
    .toLowerCase()
    .replace(/n['’]t\b/g, ' not')
    .replace(/[^\p{L}\p{N}%+=/ ]+/gu, ' ')
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word))
    .map(stem);
  return [...new Set(words)].join(' ').slice(0, 600) || 'this';
}

/** Rough closeness of two doubts, 0 to 1. Only used to pick which saved ones the model looks at. */
export function doubtOverlap(a, b) {
  const left = new Set(String(a).split(' ').filter(Boolean));
  const right = new Set(String(b).split(' ').filter(Boolean));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / Math.max(left.size, right.size);
}

/** Anything that could identify the person asking is answered, but never reused for somebody else. */
export function looksPersonal(text) {
  return /\b(?:my (?:name|marks?|score|roll|number|father|mother|mom|dad|sister|brother|family|friend|girlfriend|boyfriend|teacher|professor|prof|parents?)|i(?:'m| am) (?:from|a|an|so|feeling)|i feel|i failed)\b|@|\b\d{6,}\b/i.test(
    String(text ?? ''),
  );
}

export const QUICK_ASKS = {
  simpler: 'I did not get this. Explain this exact point again in a much simpler way, with a tiny everyday picture.',
  example: 'Give me one fresh real-life example of this exact point, ideally Indian and relatable for a college student.',
  exam: 'How do I write this exact point in the exam? Give the line that gets the marks and one mistake to avoid.',
};
