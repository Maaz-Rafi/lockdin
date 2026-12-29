import { BLOCK, joined, MAX_LISTEN, RATE } from './pocket.mjs';

const STEP = RATE / 50;
const loud = (sound) => {
  const levels = [];
  for (let at = 0; at + STEP <= sound.length; at += STEP) {
    let sum = 0;
    for (let i = at; i < at + STEP; i++) sum += sound[i] * sound[i];
    levels.push(Math.sqrt(sum / STEP));
  }
  return levels;
};
const near = (levels, share) => [...levels].sort((a, b) => a - b)[Math.floor((levels.length - 1) * share)] ?? 0;

/**
 * The part of a recording the model hears (mono, 24 kHz). It has to end in a pause: when it stops in the
 * middle of a word, the model swallows the first word of every line it says.
 */
export function listeningPart(sound) {
  const levels = loud(sound);
  const speech = near(levels, 0.95);
  if (speech < 0.01) return { problem: 'I can hardly hear anything. Hold the phone or microphone closer and record again.' };
  const quiet = Math.max(speech * 0.08, near(levels, 0.05) * 1.6);
  if (near(levels, 0.05) > speech * 0.25) return { problem: 'There is too much noise behind the voice. Switch off the fan or music and record again.' };
  const first = Math.max(0, levels.findIndex((level) => level > quiet) - 5);
  const limit = Math.min(levels.length, first + MAX_LISTEN * 50 - 15);
  // The last pause of at least 0.2 seconds that still fits.
  let end = 0;
  let run = 0;
  for (let i = first; i < limit; i++) {
    run = levels[i] <= quiet ? run + 1 : 0;
    if (run >= 10) end = i + 1;
  }
  if (limit === levels.length) {
    let last = levels.length;
    while (last > first && levels[last - 1] <= quiet) last--;
    // Short enough to be used whole.
    end = Math.min(levels.length, Math.max(end, last + 5));
  }
  if (end - first < 8 * 50) return { problem: end || levels.length < 8 * 50 + first ? 'That is too short. Talk for at least 20 seconds, with small pauses between the sentences.' : 'I could not find a pause. Leave a small gap between the sentences and record again.' };
  const part = sound.slice(first * STEP, end * STEP);
  const fade = RATE / 50;
  for (let i = 0; i < fade; i++) part[part.length - 1 - i] *= i / fade;
  let peak = 0;
  for (const value of part) peak = Math.max(peak, Math.abs(value));
  const evened = part.map((value) => (value / peak) * 0.9);
  const tail = RATE * 0.25;
  const length = Math.ceil((evened.length + tail) / BLOCK) * BLOCK;
  return { part: joined([evened, new Float32Array(length - evened.length)]) };
}

/** One loudness for every line, without the silence around it. */
export function tidyLine(sound) {
  const levels = loud(sound);
  const speech = near(levels, 0.9);
  if (speech < 0.003) return null;
  const start = levels.findIndex((level) => level > speech * 0.05);
  const stop = levels.findLastIndex((level) => level > speech * 0.05);
  const cut = sound.slice(Math.max(0, start - 3) * STEP, (stop + 8) * STEP);
  let peak = 0;
  for (const value of cut) peak = Math.max(peak, Math.abs(value));
  const gain = Math.min(0.17 / speech, 0.95 / peak);
  return cut.map((value) => value * gain);
}

export const toInt16 = (sound) => Int16Array.from(sound, (value) => Math.round(Math.max(-1, Math.min(1, value)) * 32767));
export const fromInt16 = (data) => Float32Array.from(data, (value) => value / 32767);
