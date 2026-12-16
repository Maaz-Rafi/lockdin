import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  rankAndAwardGroupParticipants,
  scoreAnswerPoints,
} from '../../src/lib/learning/group-battle-scoring.mjs';

test('group battle scoring awards speed-weighted points only for correct answers', () => {
  assert.equal(scoreAnswerPoints(false, 30, 500), 0);
  assert.equal(scoreAnswerPoints(true, 30, 0), 150);
  assert.equal(scoreAnswerPoints(true, 30, 15000), 125);
  assert.equal(scoreAnswerPoints(true, 30, 30000), 100);
});

test('group battle ranking applies standard competition tie-skipping (1, 1, 3) and exact XP tiers (200/100/50/10)', () => {
  const ranked = rankAndAwardGroupParticipants([
    { user_id: 'host-mod', is_playing: false, score: 0, correct_count: 0, answered_count: 0 },
    { user_id: 'u1', is_playing: true, score: 420, correct_count: 3, total_response_ms: 9000, answered_count: 5 },
    { user_id: 'u2', is_playing: true, score: 420, correct_count: 3, total_response_ms: 11000, answered_count: 5 },
    { user_id: 'u3', is_playing: true, score: 310, correct_count: 2, total_response_ms: 14000, answered_count: 5 },
    { user_id: 'u4', is_playing: true, score: 120, correct_count: 1, total_response_ms: 19000, answered_count: 5 },
    { user_id: 'u5-afk', is_playing: true, score: 0, correct_count: 0, total_response_ms: 0, answered_count: 0 },
  ]);

  assert.equal(ranked.some((r) => r.user_id === 'host-mod'), false);
  const byId = Object.fromEntries(ranked.map((r) => [r.user_id, r]));
  assert.equal(byId.u1.final_rank, 1);
  assert.equal(byId.u1.xp_awarded, 200);
  assert.equal(byId.u2.final_rank, 1);
  assert.equal(byId.u2.xp_awarded, 200);
  assert.equal(byId.u3.final_rank, 3);
  assert.equal(byId.u3.xp_awarded, 50);
  assert.equal(byId.u4.final_rank, 4);
  assert.equal(byId.u4.xp_awarded, 10);
  assert.equal(byId['u5-afk'].xp_awarded, 0);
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
