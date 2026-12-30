import { doubtKey } from './lesson.mjs';
import { parseModelJson, salvageJsonArray } from '../guide/model-json.mjs';

/** A long doubt is welcome. Only the first 600 characters are kept with the answer. */
export const MAX_DOUBT = 1500;
export const MAX_DOUBT_BEATS = 6;

/**
 * Reads a doubt's answer, also while it is still being written or when it was cut off part-way.
 * `ready` is true once the notes in front of the answer are there, so the finished lines can be shown.
 * @param {string} raw
 */
export function readDoubtText(raw) {
  const text = String(raw ?? '');
  const whole = parseModelJson(text);
  const flag = (name) => (whole ? whole[name] : new RegExp(`"${name}"\\s*:\\s*(true|false|"?\\d+"?)`).exec(text)?.[1]);
  const on = (name) => String(flag(name)) === 'true';
  const beats = whole ? (Array.isArray(whole.beats) ? whole.beats : []) : salvageJsonArray(text, 'beats');
  return {
    whole: Boolean(whole),
    ready: Boolean(whole) || (flag('same_as') !== undefined && flag('needs_web') !== undefined),
    sameAs: Number(String(flag('same_as') ?? 0).replace(/"/g, '')) || 0,
    standalone: on('standalone'),
    onTopic: String(flag('on_topic')) !== 'false',
    needsWeb: on('needs_web'),
    beats,
  };
}

/**
 * The lines that share the most words with a doubt, best first.
 * @param {string} question
 * @param {string[]} lines
 */
export function closestLines(question, lines, max = 6) {
  const asked = new Set(doubtKey(question).split(' ').filter((word) => word.length > 2));
  return lines
    .map((line, i) => {
      const words = new Set(doubtKey(line).split(' '));
      return { i, line, score: [...asked].filter((word) => words.has(word)).length };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max);
}
