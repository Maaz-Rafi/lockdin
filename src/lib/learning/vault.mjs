/** Pure helpers for The Vault: which file goes where, and what a search finds. */

/** The three columns of a folder, in order. */
export const shelves = [
  { id: 'class', title: 'Class notes', short: 'Class' },
  { id: 'plus', title: 'LOCKD+ notes', short: 'LOCKD+' },
  { id: 'short', title: 'Short notes', short: 'Short' },
];

export function shelfOf(category) {
  if (category === 'professor' || category === 'teacher') return 0;
  if (category === 'premium_lockdin' || category === 'premium') return 1;
  return 2;
}

/** What a student calls the file: PPT, PDF, DOC, SHEET, PIC or LINK. */
export function fileType(kind) {
  const types = { ppt: 'PPT', pptx: 'PPT', pdf: 'PDF', docx: 'DOC', xlsx: 'XLS', jpeg: 'PIC', png: 'PIC', link: 'LINK' };
  return types[kind] ?? 'FILE';
}

/** A PowerPoint has slides, everything else has pages. */
export const pageWord = (kind) => (fileType(kind) === 'PPT' ? 'slide' : 'page');

const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const lettersOnly = (text) => tidy(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** When a chapter has several files of one kind, the part of the title that tells them apart. */
export function fileNames(files, chapterName) {
  if (files.length < 2) return files.map((file) => fileType(file.file_kind));
  const chapter = lettersOnly(chapterName);
  const names = files.map((file) => {
    const words = lettersOnly(file.title);
    const rest = (chapter ? words.replace(chapter, ' ') : words)
      .replace(/\b(chapter|unit|ch)\s*\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
    return rest ? rest[0].toUpperCase() + rest.slice(1) : '';
  });
  return names.map((name, i) => name && names.indexOf(name) === names.lastIndexOf(name) ? name : `${fileType(files[i].file_kind)} ${i + 1}`);
}

/** One row per chapter that has files, then one row for files that belong to the whole subject. */
export function folderRows(subjectId, chapters, resources) {
  const files = resources.filter((file) => file.subject_id === subjectId);
  const row = (chapter, own) => ({
    id: chapter?.id ?? 'whole',
    number: chapter ? tidy(chapter.display_label) || String(chapter.unit_number) : '',
    name: chapter ? chapter.name : 'Whole subject',
    cells: shelves.map((_, shelf) => own.filter((file) => shelfOf(file.category) === shelf)),
  });
  const known = new Set(chapters.map((chapter) => chapter.id));
  const rows = chapters.filter((chapter) => chapter.subject_id === subjectId)
    .map((chapter) => row(chapter, files.filter((file) => file.unit_id === chapter.id)));
  rows.push(row(null, files.filter((file) => !file.unit_id || !known.has(file.unit_id))));
  return rows.filter((item) => item.cells.some((cell) => cell.length));
}

/** The words a student typed, ready to match with. */
export function searchWords(text) {
  return [...new Set((tidy(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8))];
}

/** "cultures" should also find "culture" and "cultural". */
const root = (word) => (word.length > 4 ? word.replace(/(ies|ing|ed|es|e|s|y)$/, '') : word);

export function matchesAll(words, ...fields) {
  const text = fields.join(' ').toLowerCase();
  return words.length > 0 && words.every((word) => text.includes(root(word)));
}

function finder(words) {
  const roots = words.map(root).filter(Boolean).sort((a, b) => b.length - a.length);
  // Only letters and digits get here, so nothing needs escaping.
  return roots.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${roots.join('|')})[\\p{L}\\p{N}]*`, 'giu') : null;
}

/** Splits text into plain and highlighted pieces. */
export function highlight(text, words) {
  const find = finder(words);
  if (!find) return [{ text, hit: false }];
  const parts = [];
  let from = 0;
  for (const match of text.matchAll(find)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index), hit: false });
    parts.push({ text: match[0], hit: true });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}

/** A short piece of the slide around the first matching word. */
export function snippet(content, words, size = 130) {
  const text = tidy(content);
  const find = finder(words);
  const at = find ? text.search(find) : -1;
  if (at < 0) return null;
  let start = Math.max(0, at - Math.floor(size / 3));
  if (start) start = text.indexOf(' ', start) + 1 || start;
  if (start > at) start = at;
  let end = Math.min(text.length, start + size);
  if (end < text.length) end = Math.max(text.lastIndexOf(' ', end), at + 1);
  if (end <= start) end = Math.min(text.length, start + size);
  return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

/** Best slides first, one result per slide, and no single file fills the whole list. */
export function rankSlides(chunks, words, limit = 8, perFile = 3) {
  const best = new Map();
  for (const chunk of chunks) {
    const text = snippet(chunk.content, words);
    if (!text) continue;
    const hits = highlight(tidy(chunk.content), words).filter((part) => part.hit).map((part) => part.text.toLowerCase());
    const found = words.filter((word) => hits.some((hit) => hit.startsWith(root(word)))).length;
    const score = found * 100 + Math.min(20, hits.length);
    const key = `${chunk.resource_id}:${chunk.page_number}`;
    if (!best.has(key) || best.get(key).score < score)
      best.set(key, { resourceId: chunk.resource_id, page: chunk.page_number, text, score });
  }
  const used = new Map();
  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.resourceId.localeCompare(b.resourceId) || a.page - b.page)
    .filter((item) => {
      const count = used.get(item.resourceId) ?? 0;
      used.set(item.resourceId, count + 1);
      return count < perFile;
    })
    .slice(0, limit)
    .map(({ resourceId, page, text }) => ({ resourceId, page, text }));
}

/** The newest file the student left in the middle. Nothing to continue on slide 1 or on the last slide. */
export function lastStop(progress, resources) {
  for (const entry of progress) {
    const file = resources.find((item) => item.id === entry.resource_id && item.accessible && item.file_kind !== 'link');
    const page = Number(entry.last_page);
    const total = Number(file?.page_count ?? 0);
    if (file && page > 1 && (!total || page < total)) return { resourceId: file.id, page };
  }
  return null;
}
