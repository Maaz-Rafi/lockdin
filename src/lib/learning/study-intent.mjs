const notes = /\b(notes?|summari[sz]\w*|revision (?:guide|pack)|study (?:guide|pack)|cheat sheet)\b/i;
const chapterScope = /\b(?:chapters|chapter[ -]by[ -]chapter|chapter[ -]wise|each (?:chapter|unit|lesson)|last chapter|chapter \d+\s+(?:through|to))\b/i;
const allFiles = /\b(?:all|every)\s+(?:of\s+)?(?:(?:my|the|these|selected|attached|pdf)\s+)*(?:sources|files|pdfs?|documents)\b/i;

export function wantsStudyPack(question) {
  const separately = /\b(?:chapter[ -](?:wise|by[ -]chapter)|each (?:chapter|unit|lesson)|one by one)\b/i.test(question);
  if (!separately && /\b(?:compare|contrast|comparison table|differences between)\b/i.test(question)) return false;
  if (!separately && /\b(?:quiz me|flashcards|mcqs?|practice questions|important topics)\b/i.test(question)) return false;
  return (notes.test(question) && chapterScope.test(question)) || /\b(?:exam|revision|study) pack\b/i.test(question);
}

export function wantsAllFiles(question) {
  return allFiles.test(question);
}

export function wordTarget(question) {
  const matches = [...question.matchAll(/\b(\d{1,3}(?:,\d{3})+|\d+)\s*(?:[-–]\s*)?words?\b/gi)];
  const match = matches.at(-1);
  if (!match) return null;
  const words = Number(match[1].replaceAll(',', ''));
  const around = question.slice(Math.max(0, match.index - 22), match.index + match[0].length + 26);
  const after = question.slice(match.index + match[0].length, match.index + match[0].length + 28);
  const perChapter = /^\s*(?:for\s+each|per|each)\s+(?:chapter|unit|lesson)/i.test(after);
  return { words, total: !perChapter && /\b(?:total|altogether|combined|overall|across all)\b/i.test(around) };
}

export function outputBudget(words) {
  return Math.min(6144, Math.max(1024, Math.ceil(words * 3.4 + 1100)));
}

export function chapterTargets(words, total, count) {
  if (!count) return [];
  return Array.from({ length: count }, (_, i) => total
    ? Math.floor(words / count) + Number(i < words % count)
    : words);
}

export function normalizedChapter(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function splitWordTarget(words) {
  return chapterTargets(words, true, Math.ceil(words / 1000));
}

export function markdownWords(text) {
  return (text.replace(/\[S\d+\]/g, '').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || []).length;
}

export function revisionChapter(question, chapters) {
  if (!/\b(?:shorter|longer|expand|condense|rewrite|revise|simplify)\b/i.test(question)) return undefined;
  const names = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const numbered = question.match(/\bchapter\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i)?.[1];
  if (numbered) return chapters.find(chapter => chapter.number === (Number(numbered) || names.indexOf(numbered.toLowerCase()) + 1));
  const normalized = ` ${normalizedChapter(question)} `;
  return chapters.find(chapter => normalized.includes(` ${normalizedChapter(chapter.title)} `));
}
