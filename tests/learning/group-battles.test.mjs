import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  BATTLE_XP, DAILY_ANSWERS, DAILY_LOSS, MIN_GROUP, prizes, QUIZ_XP, signed, STAKE, topicTestXp,
} from '../../src/lib/xp/pot.mjs';

test('the pot is split 70/30 for four players and 60/30/10 from five, and never makes or loses XP', () => {
  assert.equal(STAKE, 25);
  assert.equal(MIN_GROUP, 4);
  assert.deepEqual(prizes(4), [70, 30]);
  assert.deepEqual(prizes(5), [76, 37, 12]);
  assert.deepEqual(prizes(10), [150, 75, 25]);
  for (let players = 2; players <= 50; players++) {
    const cut = prizes(players);
    assert.equal(cut.reduce((a, b) => a + b), players * STAKE);
    assert.equal(cut.length, players < 3 ? 1 : players < 5 ? 2 : 3);
    assert.deepEqual(cut, [...cut].sort((a, b) => b - a));
  }
  assert.deepEqual([signed(12), signed(-25), signed(0)], ['+12', '\u221225', '0']);
});

test('a topic test pays by how hard it was', () => {
  assert.equal(topicTestXp(['easy', 'easy', 'medium']), 15);
  assert.equal(topicTestXp(['medium', 'hard', 'medium']), 25);
  assert.equal(topicTestXp(['medium', 'hard', 'exam_killer']), 40);
  assert.equal(topicTestXp([]), 25);
  assert.equal(topicTestXp([undefined]), 25);
});

test('the numbers on screen are the numbers the database pays', () => {
  const sql = readFileSync('supabase/migrations/20270102000001_xp_pots.sql', 'utf8');
  assert.ok(sql.includes(`WHEN 'easy' THEN ${QUIZ_XP.easy} WHEN 'hard' THEN ${QUIZ_XP.hard} ELSE ${QUIZ_XP.medium} END;`));
  assert.ok(sql.includes(`WHEN 'easy' THEN ${BATTLE_XP.easy} WHEN 'hard' THEN ${BATTLE_XP.hard} ELSE ${BATTLE_XP.medium} END`));
  assert.ok(sql.includes(`greatest(0, ${DAILY_ANSWERS} - coalesce(sum(answers),0))`));
  assert.ok(sql.includes(`<= ${DAILY_LOSS}\n`));
  assert.ok(sql.includes(`cardinality(players),0)<${MIN_GROUP} THEN`));
  assert.ok(sql.includes(`SET stake=${STAKE} WHERE`) && sql.includes(`NEW.stake := ${STAKE};`));
  // The rule that broke "mark as solved": this must name the same kinds as the index does.
  assert.ok(sql.includes("ON CONFLICT(kind,source_id) WHERE kind NOT IN ('quiz','battle','mission','group_battle')"));
  for (const name of ['award_answer_xp(uuid,uuid,integer)', 'close_stale_group_battles()'])
    assert.ok(new RegExp(`REVOKE ALL[^;]*${name.replace(/[()]/g, '\\$&')}[^;]*FROM PUBLIC, anon, authenticated;`).test(sql), name);
});

test('XP in a pot is safe from the host: no early end, no skipped answers, and four players to start', () => {
  const server = readFileSync('src/lib/learning/group-battles.ts', 'utf8');
  assert.match(server, /room\.current_round !== null && room\.reveal_until\)/);
  assert.match(server, /everyone has XP in it/);
  assert.match(server, /playingCount \?\? 0\) < MIN_GROUP/);
  assert.match(readFileSync('src/lib/learning/battles.ts', 'utf8'), /action==='join'\|\|action==='ready'\) await requireStake/);
});

test('group battles SQL enforces service-role RLS, private Realtime guards, and idempotent global XP awards', () => {
  const sql = readFileSync('supabase/migrations/20261221000002_group_battles.sql', 'utf8');
  assert.match(sql, /'group_battle'/);
  assert.match(sql, /CREATE POLICY group_battle_receive ON realtime\.messages/);
  assert.match(sql, /CREATE POLICY group_battle_anon_guard ON realtime\.messages/);
  assert.match(sql, /CREATE POLICY group_battle_publish_guard ON realtime\.messages/);
  assert.match(sql, /ON CONFLICT \(kind, source_id, student_id\) DO NOTHING/i);
  assert.match(sql, /finalize_group_battle\(p_room_id uuid\)[\s\S]*SET search_path = ''/i);
  assert.doesNotMatch(sql, /\bEXECUTE\s+['$]/i);
});

test('Quiz Arena, 1v1 Battle Arena, and Group Battles render Kahoot shape controls and single Global Leaderboard', () => {
  const choices = readFileSync('src/components/arena/KahootChoices.tsx', 'utf8');
  for (const symbol of ['▲', '◆', '●', '■']) {
    assert.ok(choices.includes(symbol), `Missing Kahoot symbol ${symbol}`);
  }
  const quiz = readFileSync('src/app/(student)/quiz/page.tsx', 'utf8');
  assert.match(quiz, /<KahootChoices/);

  const battles = readFileSync('src/components/battles/Battles.tsx', 'utf8');
  assert.match(battles, /<KahootChoices/);
  assert.match(battles, /Group Quiz Rooms/);

  const board = readFileSync('src/app/(student)/leaderboard/page.tsx', 'utf8');
  assert.match(board, /Global XP Leaderboard/);
});
