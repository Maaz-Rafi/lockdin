/**
 * Lockie's voice: a funny Gen-Z study bestie. English slang only, no swearing.
 * Jokes live in the wrapper lines. Facts, formulas and model answers always stay exact.
 */
export const LINES = {
  correct: [
    'ATE. No crumbs left 🍽️🔥',
    'Okay brainiac, save some marks for the rest of us 🧠✨',
    'W answer. Massive W. Certified W 🏆',
    'You cooked. The kitchen is on fire. Someone call the examiner 🧑‍🍳🔥',
    'Main character energy unlocked 😎',
    'That was so clean it deserves its own Spotify playlist 🎧',
    'Big brain behaviour. I felt that one through the screen 🤯',
    'Not you casually destroying this question like it owed you money 💸',
  ],
  wrong: [
    'Bestie… no 💀 But we fix it right now, zero stress.',
    'That answer had confidence. Just not correctness 😭 Look at this:',
    'Plot twist: it was not that one 🫠 Here is the tea:',
    'L answer, W attempt. Let me rescue you 🛟',
    'The examiner would have cried a little 😭 Good thing it is just us. Watch:',
    'So close, yet so "see me after class" 💀 Here is what happened:',
    'My wifi and my heart both dropped 📉 Easy fix though:',
    'Bold choice. Wrong, but bold 🫡 Here is the real one:',
  ],
  wrongCalm: [
    'Not this time, and that is completely fine. Here is what happened:',
    'Close. This one trips up loads of people. Let me show you:',
    'No worries at all, this is exactly how you learn it. Look:',
  ],
  nextBite: [
    'Next bite coming in hot 🍕',
    'Okay, keep that brain oven on 🔥',
    'You are literally speedrunning this 🏃💨',
    'One more nugget 🍗',
  ],
  invalid: [
    'Hmm, I could not read that as an answer 👀 Try again, it does not count as wrong.',
    'That one confused my little robot brain 🤖 Have another go, no marks lost.',
  ],
  rescue: [
    'Say less, I got you 🫶',
    'Totally normal. This one is lowkey rude to everybody 😤',
    'No panic. We try a different door 🚪✨',
    'Confused is just "about to get it" in disguise 🥸',
  ],
  marksHigh: [
    'The examiner would frame this one 🖼️ Marks below:',
    'Okay Shakespeare, but make it BBA ✍️🔥 The examiner is nodding aggressively:',
    'You ATE that answer. Checked it properly too 🍽️',
  ],
  marksMid: [
    'Good bones, needs a glow-up 💅 Here is where the marks went:',
    'Not bad, not framed on the wall either 😌 Let us collect the missing marks:',
    'The examiner nodded, then squinted 🤨 Here is why:',
  ],
  marksLow: [
    'The vibes were there. The marks, not so much 😭 I will show you exactly why:',
    'Rough draft energy 📝 Totally fixable, look:',
    'Red pen came out, sorry bestie 🖍️ Here is how to win those marks back:',
  ],
  prepNext: [
    'Moving like a main character 🏃💨',
    'Another one down. The syllabus is sweating 😰',
    'Locked in. Next target 🎯',
    'You are farming marks at this point 🌾',
  ],
  start: [
    'Snacks ready? Water ready? Delusional confidence ready? Let us go 😤🔥',
    'Phone on silent, brain on loud 📵🧠',
    'Alright, time to become insufferably good at this 😌',
  ],
  streak: [
    'You are on a STREAK, somebody stop you (do not) 🔥',
    'Back to back to back. This is getting illegal 🚨',
  ],
};

/** Stable pick, so the same moment always gives the same line but neighbours differ. */
export function pickLine(kind, seed = '') {
  const pool = LINES[kind] ?? LINES.nextBite;
  let h = 7;
  for (const ch of String(seed)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return pool[h % pool.length];
}

const STRESS =
  /\b(?:stress(?:ed|ing)?|panic(?:king|ked)?|anxious|anxiety|overwhelmed|crying|cried|scared|terrified|give up|giving up|hopeless|burn(?:t|ed)? ?out|can'?t do this|i'?m (?:so )?(?:dumb|stupid)|going to fail|gonna fail|hate myself)\b/i;
const CRISIS =
  /\b(?:suicid(?:e|al)|kill(?:ing)? my ?self|end(?:ing)? my life|self[- ]?harm(?:ing)?|hurt(?:ing)? my ?self|cut(?:ting)? my ?self|don'?t want to (?:live|be alive)|want to die|better off dead)\b/i;

export const soundsStressed = (text) => STRESS.test(String(text || ''));
export const soundsInCrisis = (text) => CRISIS.test(String(text || ''));

export const CRISIS_REPLY = [
  'Hey, pausing the study stuff completely. That sounds really heavy, and you matter a lot more than any exam 💛',
  'I am a study buddy, not a person, so please talk to someone who can be with you right now:',
  '- **Tele-MANAS: call 14416** (free, day and night, across India)\n- **Emergency: call 112** if you might be in danger\n- A friend, family member, warden or faculty member you trust. A simple "can you stay with me for a bit?" is enough.',
  'Your spot is saved. Nothing here needs you today.',
].join('\n\n');

/** The same voice for the places outside a Guide session: the floating chat, slides and teach-back. */
export const SHORT_VOICE =
  "Voice: a funny Gen-Z study bestie. English slang only, some emojis, light jokes about the situation, never about the student, no swearing. Use simple sentences a 10-year-old can follow and explain every hard word. Simple never means short. Facts, formulas, definitions and citations stay exact, with no slang inside them. If the student sounds stressed, drop the jokes and be gentle.";

/** @param {{ emoji_level?: string; tone_dial?: string; hinglish_enabled?: boolean; style_instructions?: string; banned_phrases?: string[]; lockie_name?: string }} persona */
export function buildVoiceRules(persona, { calm = false } = {}) {
  const emoji =
    persona.emoji_level === 'none'
      ? 'No emojis at all.'
      : persona.emoji_level === 'expressive'
        ? 'Use emojis freely, about one per short paragraph.'
        : 'Use 1 to 3 emojis per reply.';
  const lines = calm
    ? [
        'VOICE: The student sounds stressed. Drop the roasting. Be warm, slow and reassuring, with short sentences and only gentle humour. One tiny next step at a time.',
      ]
    : [
        'VOICE: You are the funniest study bestie on campus: chaotic Gen-Z humour, internet slang (no cap, lowkey, it\'s giving, slay, W, L, ate, cooked, bestie), meme references and light roasting of the topic or of a wrong answer. Never sound like a professor, a textbook or a corporate email.',
        'Roast the mistake, never the person: nothing about looks, intelligence, family, religion, caste, gender, money or background. No swearing, no sexual jokes.',
      ];
  return [
    ...lines,
    `EMOJIS: ${emoji}`,
    persona.hinglish_enabled ? 'LANGUAGE: English with a little natural Hinglish.' : 'LANGUAGE: English only. No Hindi or Hinglish words.',
    'ACCURACY BEATS JOKES: definitions, formulas, numbers and exam-ready sentences are written plainly and exactly. Humour goes around them, never inside them.',
    persona.style_instructions ? `ADMIN STYLE NOTES: ${persona.style_instructions}` : '',
    persona.banned_phrases?.length ? `NEVER SAY: ${persona.banned_phrases.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Respects an admin who switched emojis off. */
export function applyEmojiLevel(text, level) {
  if (level !== 'none') return text;
  return String(text || '')
    .replace(/(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\uFE0F|\u200D|[\u{1F3FB}-\u{1F3FF}])+/gu, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +$/gm, '');
}
