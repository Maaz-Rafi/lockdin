'use client';

import Link from 'next/link';
import { Coins } from 'lucide-react';
import { Panel, arena, type Level } from '@/components/arena/FightNight';
import type { XpSlip } from '@/lib/battle-types';
import { BATTLE_XP, DAILY_LOSS, MIN_GROUP, QUIZ_XP, STAKE, TUTOR_TOPIC_XP, prizes, signed } from '@/lib/xp/pot.mjs';

/** Colours a change in XP and writes it with its sign. */
export const Xp = ({ value }: { value: number }) => (
  <span className={value > 0 ? arena.up : value < 0 ? arena.down : undefined}>{signed(value)} XP</span>
);

/** Too little XP for the pot: how much is missing and the quickest ways to earn it. */
export function NeedXp({ xp }: { xp: number }) {
  return (
    <Panel title={`You need ${STAKE} XP to fight`} extra={<span className={arena.soft}>{xp} of {STAKE} XP</span>}>
      <div className="grid gap-4">
        <span className={arena.potBar} role="img" aria-label={`${xp} of ${STAKE} XP`}><i style={{ width: `${Math.min(100, (xp * 100) / STAKE)}%` }} /></span>
        <p>Every fighter puts {STAKE} XP in the pot, and right now your pockets are giving empty. Earn {STAKE - xp} more and the ring is yours.</p>
        <ul className={arena.waysIn}>
          <li><Link href="/quiz"><b>{QUIZ_XP.easy} to {QUIZ_XP.hard} XP</b> for each right answer in a solo quiz</Link></li>
          <li><Link href="/ai-tutor"><b>{TUTOR_TOPIC_XP} XP</b> for one AI Tutor topic</Link></li>
          <li><Link href="/doubts"><b>60 XP</b> when your answer solves a doubt</Link></li>
        </ul>
      </div>
    </Panel>
  );
}

/** What everyone puts in and who takes it, for the lobby, the setup page and the waiting room. */
export function PotRules({ kind, players, level }: { kind: 'duel' | 'group'; players?: number; level?: Level | string }) {
  const rate = level && level in BATTLE_XP ? BATTLE_XP[level as Level] : null;
  const answers = rate ? `Each right answer pays ${rate} XP on top, even if you lose.` : `Each right answer pays ${BATTLE_XP.easy} to ${BATTLE_XP.hard} XP on top, even if you lose.`;
  if (kind === 'duel') {
    return (
      <Panel title="The pot">
        <div className={arena.pot}>
          <p><b>{STAKE}</b> from you</p><i aria-hidden="true">+</i><p><b>{STAKE}</b> from them</p><i aria-hidden="true">=</i>
          <p data-win="true"><b>{STAKE * 2} XP</b> winner takes all</p>
        </div>
        <ul className={arena.potNotes}>
          <li>Win and you are {STAKE} XP up. Lose and your {STAKE} XP is theirs.</li>
          <li>{answers}</li>
          <li>A tie gives everyone their {STAKE} back. Leaving halfway does not.</li>
          <li>Three pots a day with the same person, and you can never lose more than {DAILY_LOSS} XP in a day. After that you fight for fun.</li>
        </ul>
      </Panel>
    );
  }
  const live = players !== undefined && players >= MIN_GROUP;
  const rows = [...new Set([MIN_GROUP, 5, 10, 20, ...(live ? [players] : [])])].sort((a, b) => a - b);
  return (
    <Panel title="The pot" extra={live ? <span className={arena.potNow}><Coins size={18} aria-hidden="true" /> {players * STAKE} XP right now</span> : undefined}>
      <p>Everyone puts in {STAKE} XP. More people, bigger pot. The top 3 share it, or the top 2 when only 4 play.</p>
      <div className="overflow-x-auto">
        <table className={`${arena.scores} ${arena.potTable}`}>
          <thead><tr><th>Players</th><th>Pot</th><th>1st</th><th>2nd</th><th>3rd</th></tr></thead>
          <tbody>{rows.map((count) => {
            const cut = prizes(count);
            return <tr key={count} data-me={live && count === players}><td>{count}{live && count === players ? ' (you now)' : ''}</td><td>{count * STAKE}</td><td>{cut[0]}</td><td>{cut[1]}</td><td>{cut[2] ?? '-'}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <ul className={arena.potNotes}>
        <li>{answers}</li>
        <li>You need at least one right answer to win from the pot. Your {STAKE} XP goes in only when the host rings the bell.</li>
        <li>You can never lose more than {DAILY_LOSS} XP in a day.</li>
      </ul>
    </Panel>
  );
}

/** The receipt after a fight: what went in, what came out, and what the answers paid. */
export function XpReceipt({ slip, note }: { slip: XpSlip; note: string }) {
  return (
    <Panel title="What it did to your XP">
      <dl className={arena.receipt}>
        <div><dt>You put in the pot</dt><dd><Xp value={-slip.stake} /></dd></div>
        <div><dt>You took from the pot</dt><dd><Xp value={slip.prize} /></dd></div>
        <div><dt>Your right answers</dt><dd><Xp value={slip.answers} /></dd></div>
        <div data-total="true"><dt>Total</dt><dd><Xp value={slip.total} /></dd></div>
      </dl>
      <p className={arena.soft}>{note}</p>
    </Panel>
  );
}
