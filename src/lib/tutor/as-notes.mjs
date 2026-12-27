import { focusTerms } from '../guide/ask-focus.mjs';

/** How a passage from the whiteboard lessons starts, so prompts and fallbacks can recognise it. */
export const BOARD_NOTES = "Lockie's whiteboard lesson";

/** What stands on the board, as plain words. Pictures and slides say nothing without being seen. */
export function showText(show) {
  switch (show?.t) {
    case 'title': return '';
    case 'note': return show.text;
    case 'exam': return `Write this in the exam: ${show.text}`;
    case 'define': return `${show.term}: ${show.meaning}`;
    case 'formula': return `Formula: ${show.text}${show.meaning ? ` (${show.meaning})` : ''}`;
    case 'list': return `${show.title ? `${show.title}: ` : ''}${show.items.join('; ')}`;
    case 'steps': return `${show.title ? `${show.title}: ` : ''}${show.items.map((item, i) => `${i + 1}) ${item}`).join(' ')}`;
    case 'table': return `${show.title ? `${show.title}: ` : ''}${show.head.join(' | ')} / ${show.rows.map((row) => row.join(' | ')).join(' / ')}`;
    case 'sketch': return `${show.title ? `${show.title}: ` : ''}${show.items.map((item) => item.label).join(show.link === 'vs' ? ' vs ' : ', ')}`;
    case 'trick': return `Memory trick: ${show.text}${show.items.length ? ` (${show.items.join('; ')})` : ''}${show.meaning ? ` ${show.meaning}` : ''}`;
    case 'tree': return `${show.root}: ${show.branches.map((branch) => branch.label + (branch.items.length ? ` (${branch.items.join(', ')})` : '')).join('; ')}`;
    case 'chat': return show.lines.map((item) => `${item.who}: "${item.text}"`).join(' ');
    case 'myth': return `Common mistake: ${show.myth} Truth: ${show.fact}`;
    default: return '';
  }
}

const hits = (text, terms) => {
  const lower = String(text).toLowerCase();
  return terms.filter((term) => lower.includes(term)).length;
};

/**
 * The topics that are about what was asked, best first. When nothing matches, one chapter is still useful
 * as a whole; several chapters are not, because then nothing says which one is meant.
 * @template {{ title: string, brief?: { points?: Array<{ text: string, parts?: string[] }> } | null }} T
 * @param {T[]} topics @param {string} hint @param {boolean} oneChapter @returns {T[]}
 */
export function pickTopics(topics, hint, oneChapter) {
  const terms = focusTerms(hint);
  const scored = topics
    .map((topic) => ({ topic, score: hits(topic.title, terms) * 3 + hits((topic.brief?.points ?? []).flatMap((point) => [point.text, ...(point.parts ?? [])]).join(' '), terms) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length) return scored.filter((item) => item.score * 2 >= scored[0].score).slice(0, 3).map((item) => item.topic);
  return oneChapter ? topics : [];
}

/** Lines that carry the most when there is no room for all of them. */
const WEIGHT = { define: 2, exam: 2, formula: 2, trick: 1.5, steps: 1, table: 1, myth: 1, tree: 1 };

/**
 * One lesson as notes: what Lockie says, and what the board shows. Never the questions, their answers or
 * the marking points, so a test cannot be read off them.
 */
export function lessonNotes(title, lesson, hint, max) {
  const terms = focusTerms(hint);
  const head = `[${BOARD_NOTES}: ${title}]`;
  const lines = (lesson?.beats ?? []).map((beat, i) => {
    const board = showText(beat.show);
    const text = `${beat.say}${board ? ` | On the board: ${board}` : ''}`.replace(/\*\*/g, '');
    return { i, text, score: hits(text, terms) + (WEIGHT[beat.show?.t] ?? 0) };
  });
  let room = max - head.length;
  const keep = new Set();
  for (const line of [...lines].sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (line.text.length + 1 > room) continue;
    keep.add(line.i);
    room -= line.text.length + 1;
  }
  return keep.size ? `${head}\n${lines.filter((line) => keep.has(line.i)).map((line) => line.text).join('\n')}` : '';
}
