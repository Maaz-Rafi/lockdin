import Link from 'next/link';
import { BATTLE_XP, DAILY_ANSWERS, DAILY_LOSS, MIN_GROUP, QUIZ_XP, STAKE, TOPIC_TEST_XP, TUTOR_CHAPTER_XP, TUTOR_TOPIC_XP } from '@/lib/xp/pot.mjs';

const range = (xp: { easy: number; hard: number }) => `${xp.easy} to ${xp.hard}`;
const GROUPS = [
  {
    title: 'Learn', note: `Harder pays more. Right answers earn up to ${DAILY_ANSWERS} XP a day.`,
    rows: [
      ['Right answer in a quiz or Guide Home', range(QUIZ_XP), '/quiz'],
      ['Pass a topic test in Guide Home', range(TOPIC_TEST_XP), '/guide'],
      ['Finish an AI Tutor topic', `${TUTOR_TOPIC_XP}`, '/ai-tutor'],
      ['Finish the whole AI Tutor chapter', `${TUTOR_CHAPTER_XP} more`, '/ai-tutor'],
      ['Finish a study plan task', '10', '/guide'],
    ],
  },
  {
    title: 'Help', note: 'Be the reason someone else passes.',
    rows: [
      ['Your answer solves a doubt (5 a day)', '60', '/doubts'],
      ['Ask a doubt (3 a day)', '5', '/doubts'],
    ],
  },
  {
    title: 'Fight', note: `Battles do not make XP, they move it. You can lose ${DAILY_LOSS} a day at most.`,
    rows: [
      ['1v1: you both put in 25, winner takes all', `+${STAKE} or \u2212${STAKE}`, '/arena'],
      [`Group: ${MIN_GROUP} or more put in 25, the top 3 share it`, 'grows with players', '/arena/group'],
      ['Right answer in a battle, win or lose', range(BATTLE_XP), '/arena'],
    ],
  },
] as const;

/** How XP is earned, lost and stolen, in one place. */
export function XpGuide() {
  return (
    <details className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-5 py-3 font-semibold text-[var(--text)]">
        How do I get XP, and how do I lose it? <span aria-hidden="true" className="text-xl leading-none text-[var(--accent-text)] group-open:rotate-45">+</span>
      </summary>
      <div className="grid gap-6 border-t border-[var(--line)] p-5 lg:grid-cols-3">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h2 className="text-base font-bold text-[var(--text)]">{group.title}</h2>
            <p className="mt-1 text-sm text-[var(--text-2)]">{group.note}</p>
            <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
              {group.rows.map(([what, xp, href]) => (
                <li key={what}>
                  <Link href={href} className="flex min-h-11 items-center justify-between gap-4 py-2 text-[var(--text)] hover:text-[var(--accent-text)]">
                    <span>{what}</span><b className="shrink-0 text-right tabular-nums">{xp}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
