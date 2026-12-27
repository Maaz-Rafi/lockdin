/** Splits a name into poster lines that fill the space best. `longest` is the widest line, in letters. */
export function posterLines(text, wide = 560, tall = 300) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [''], longest: 1 };
  const widest = Math.max(...words.map((word) => word.length));
  let best = null;
  for (let limit = widest; limit <= widest + 12; limit++) {
    const lines = [];
    for (const word of words) {
      const last = lines.length - 1;
      if (last >= 0 && lines[last].length + 1 + word.length <= limit) lines[last] += ' ' + word;
      else lines.push(word);
    }
    const longest = Math.max(...lines.map((line) => line.length));
    const size = Math.min(wide / (longest * 0.47), tall / (lines.length * 0.86));
    if (!best || size > best.size + 0.01) best = { lines, longest, size };
  }
  return { lines: best.lines, longest: best.longest };
}

const LINES = {
  think: [
    'No timer here. Overthink in peace.',
    'Read it twice. The question is sneaky, not you.',
    'One of these is right. The other three are just confident.',
    'If two options look like twins, one of them is lying.',
  ],
  right: [
    'Clean hit. The syllabus felt that.',
    'Okay brain, we see you.',
    'Correct, and you did not even blink.',
    'That was not luck. Okay, maybe a little. Still counts.',
  ],
  wrong: [
    'It got you this time. Read this bit, then swing again.',
    'Happens. The reason is right here, steal it.',
    'That one was a trap and it worked. Never again.',
    'Better here than in the exam hall.',
  ],
  late: ['The clock won that one. Next round, go with your gut.', 'Time ran off without you. Rude. Next one is yours.'],
  race: ['Pick one and lock it. {name} will not wait politely.', 'Trust the first answer that made sense, then lock it.'],
  hurry: ['{name} already locked in. No pressure. Okay, some pressure.', '{name} is done and probably smiling. Ignore it.'],
  locked: [
    'Locked. {name} is still staring at the screen like it owes them money.',
    'Locked. Act natural while {name} panics.',
    'Your part is done. {name} is having a moment.',
  ],
  both: ['Both locked in. Nobody breathe.', 'Two answers in. One of you is about to be quiet.'],
};

/** Lockie's line for a moment. The same round always gives the same line, so it never flickers. */
export function arenaLine(moment, seed = 0, name = 'They') {
  const list = LINES[moment] ?? LINES.think;
  return list[Math.abs(Math.trunc(seed)) % list.length].replaceAll('{name}', name);
}
