/**
 * Works out what the student is actually asking about, and checks that a reply talks about it.
 * Without this, "explain it again" explains the chapter title instead of the thing on screen.
 */

const STOP = new Set(
  (
    'about above after again also another because been before being below between both came come could does doing done down each else even every explain ' +
    'explained find from give gave going have having hello help here into itself just know like made make many mean means meant more most much need only ' +
    'other over please really said same should show some such sure tell than that their them then there these they thing things this those through ' +
    'told topic under understand understood until very want well were what when where which while will with would write your yours ' +
    'example examples simple simply simpler easy easily detail details detailed brief briefly answer question doubt meaning define definition ' +
    'describe describes concept concepts idea ideas notes note chapter subject exam lost stuck confused confusing didn dont doesn cant wont ' +
    'this that based type types kind kinds work works working lockie bestie okay thanks pls plz bro slowly better properly clearly way ways ' +
    'part bit step steps word words term terms point points line lines last next first second whole full short long different again once more'
  ).split(/\s+/),
);

/** Three-letter words that are not a subject. Anything else that short is usually an abbreviation: GDP, NPV, tax. */
const SHORT_STOP = new Set(
  (
    'the and for you are was can not but how why who its has had got get did all any our out now too way let say see use yes yea lol omg wtf idk pls plz bro sis man ' +
    'one two ten new old big bad own per via etc ago yet off may his her him she try lot bit day hey hii ask end more like just okay sir mam ive don isn'
  ).split(/\s+/),
);

/** Words so common in a subject that finding one proves nothing about the answer. */
const GENERIC =
  /^(?:societ|cultur|people|busines|compan|human|group|system|proces|theor|method|studi|study|social|market|manag|custom|person|relat|organi|structur|functio|importan|featur|charact|princip|advantag|disadvantag|differen|compar|relation|india)/;

/** Rough stem, so "castes" and "caste-based" match "caste". */
const stem = (word) => word.replace(/(?:ies|es|s|ing|ed|ly)$/, '').slice(0, 7);

/** The words that carry meaning in a question. */
export function focusTerms(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => (w.length >= 4 ? !STOP.has(w) : w.length === 3 && !SHORT_STOP.has(w)));
  return [...new Set(words.map((w) => (w.length === 3 ? w : stem(w))))].filter((w) => w.length >= 3);
}

/** "I don't get it", "explain again", "example pls": it only means something next to what is on screen. */
export function isVagueAsk(text) {
  return focusTerms(text).length === 0 && !/[\d=+*/^]/.test(String(text || ''));
}

/** The words a lesson part keeps coming back to. */
function keyTerms(text) {
  const words = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/);
  const counts = new Map();
  for (const w of words) {
    if (w.length < 4 || STOP.has(w)) continue;
    const s = stem(w);
    if (s.length >= 3) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);
}

/**
 * @param {{
 *   lastAsk?: string | null;
 *   question?: { prompt: string; topicTitle?: string } | null;
 *   bite?: { title: string; body: string } | null;
 *   lessonTitle?: string | null;
 *   topicTitle: string;
 * }} input
 * @returns {{ kind: 'question' | 'ask' | 'bite' | 'topic'; title: string; detail: string; terms: string[] }}
 */
export function resolveFocus({ lastAsk, question, bite, lessonTitle, topicTitle }) {
  if (question) {
    return { kind: 'question', title: question.topicTitle || topicTitle, detail: question.prompt.slice(0, 700), terms: [] };
  }
  if (lastAsk && !isVagueAsk(lastAsk)) {
    const title = lastAsk.replace(/\s+/g, ' ').trim();
    return { kind: 'ask', title: title.length > 90 ? `${title.slice(0, 87)}…` : title, detail: lastAsk.slice(0, 700), terms: focusTerms(lastAsk) };
  }
  if (bite) {
    return {
      kind: 'bite',
      title: lessonTitle || topicTitle,
      detail: `${bite.title}. ${bite.body.slice(0, 900)}`,
      terms: keyTerms(`${bite.title} ${bite.body}`),
    };
  }
  return { kind: 'topic', title: lessonTitle || topicTitle, detail: '', terms: focusTerms(lessonTitle || topicTitle) };
}

/** True when the reply really is about what was asked, not just about the chapter around it. */
export function coversFocus(reply, focus) {
  const terms = focus.terms ?? [];
  if (!terms.length) return true;
  const said = new Set(
    String(reply || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .map(stem),
  );
  const has = (t) => said.has(t) || (t.length >= 5 && [...said].some((w) => w.length >= 5 && (w.startsWith(t) || t.startsWith(w))));
  const special = terms.filter((t) => !GENERIC.test(t));
  if (focus.kind !== 'ask') return (special.length ? special : terms).some(has);
  const needed = special.length ? special : terms;
  return needed.filter(has).length >= Math.ceil(needed.length / 2);
}

/** Do the course notes talk about this at all? If not, the web or general knowledge has to fill in. */
export function notesCover(passages, focus) {
  if (!passages.length) return false;
  return focus.terms.length === 0 || coversFocus(passages.join('\n'), { ...focus, kind: 'ask' });
}

const ASKING =
  /\?\s*$|^(?:what|why|how|when|where|who|which|can|could|is|are|do|does|did|should|will|explain|tell|teach|give|show|help|define|hint|skip|next|stop|wait|repeat|please|pls)\b|\b(?:don'?t|do not|didn'?t|can'?t|cannot) (?:get|understand|know|remember|follow)\b|\bconfus|\bno idea\b|\bidk\b/i;

/** A question or a request to explain, as opposed to small talk. */
export const isAsking = (text) => ASKING.test(String(text || '').trim());

/** Someone who types a proper answer in the chat box is answering, not asking. */
export function looksLikeWrittenAnswer(text) {
  const clean = String(text || '').trim();
  return clean.split(/\s+/).length >= 5 && !ASKING.test(clean);
}
