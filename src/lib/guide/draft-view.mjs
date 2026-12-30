/**
 * The part of a half-written reply that is ready to be read. Lessons come in bites with a quick question
 * after each one: only the first bite is shown early, and never its question or answer.
 * @param {string} raw
 */
export function draftView(raw) {
  let text = String(raw ?? '').trimStart();
  const bite = /^\**===\s*BITE\s*:\s*/i.exec(text);
  if (bite) {
    const rest = text.slice(bite[0].length);
    const line = rest.indexOf('\n');
    if (line < 0) return '';
    const title = rest.slice(0, line).replace(/[=*#]+/g, '').trim();
    const body = rest.slice(line + 1).split(/^\s*\**(?:CHECK\s*:|===)/im)[0];
    text = `**${title}**\n\n${body}`;
  } else if (/^[=*\s]*(?:B(?:I(?:TE?)?)?)?:?$/i.test(text)) return '';
  // A drawing or a table of code only makes sense when it is finished.
  text = text.replace(/```svg[\s\S]*?```/gi, '');
  const fences = text.split('```');
  if (fences.length % 2 === 0) text = fences.slice(0, -1).join('```');
  // The same for a formula that is still open.
  const maths = text.split('$$');
  if (maths.length % 2 === 0) text = maths.slice(0, -1).join('$$');
  return text.trimEnd();
}

/**
 * What can be kept of a reply that was cut off: everything up to the last full sentence, or nothing.
 * @param {string} raw
 */
export function keepWhole(raw, least = 350) {
  const text = draftless(String(raw ?? '').trim());
  const ends = [...text.matchAll(/[.!?।](?=\s|$)|\n\n/g)];
  const at = ends.length ? ends[ends.length - 1].index + 1 : 0;
  const kept = text.slice(0, at).trim();
  return kept.length >= least ? kept : '';
}
const draftless = (text) => {
  const fences = text.split('```');
  return fences.length % 2 === 0 ? fences.slice(0, -1).join('```') : text;
};
