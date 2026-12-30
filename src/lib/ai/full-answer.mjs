/**
 * The one rule for how much Lockie writes, used by every feature that explains something.
 * Students get the whole explanation. Nothing here caps words, characters or sections.
 */
const ALWAYS =
  'Explain it fully. A short answer is a failed answer. There is no limit on words, characters or sections: never cut an explanation short, never say you are keeping it brief, and never leave a step for the student to work out alone. Every sentence must add something new, so go deeper instead of repeating or padding.';

const PARTS = `1. The direct answer in one or two sentences, so nobody waits for it.
2. What it means from zero, with every new word explained the moment it appears.
3. Why it is so and how it works, one step at a time, with the reason behind each step.
4. An everyday comparison, saying which part of it stands for which part of the real thing.
5. A full worked example with real details or numbers and every step shown.
6. What people mix it up with or get wrong, and how to tell the difference.
7. How to write it in the exam for full marks.
8. A quick recap that is easy to remember.`;

/** For answers a student reads. */
export const FULL_ANSWER = `HOW MUCH TO WRITE: ${ALWAYS}
For every study question give all of this, in this order, and skip only a part that truly does not apply:
${PARTS}
A normal question deserves about 500 to 900 words. A big one gets as many as it needs. When several things are asked, each one gets its own full explanation.
Keep long answers easy to read: ## headings, short paragraphs, lists, and a table when two things are compared.
Only three things stay short: small talk, a question about using the site, and a reply the student themselves asked to keep short.`;

/** For the explanation field of a question, a card or feedback, where headings do not fit. */
export const FULL_EXPLANATION =
  'at least 4 to 8 full sentences: why the right answer is right, how to get there step by step, why each tempting wrong answer is wrong, a small everyday example, and one line to remember it by';
