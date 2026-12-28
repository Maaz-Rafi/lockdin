import 'server-only';
import { randomInt } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { oneOf, uuid } from '@/lib/hub/server';
import { studentDisplayName } from '@/lib/auth/display-name';
import { LearningError, rateLimit, type StudentContext } from './server';
import { logActivity } from './activity-log';
import { getEffectiveStudentSemester } from './semester-scope';
import { MIN_GROUP } from '@/lib/xp/pot.mjs';
import { requireStake } from '@/lib/xp/server';
import { buildBattleQuestionSet, criteria } from './battles';

const GROUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REVEAL_MS = 5000;
const HERE_MS = 25000;

export interface GroupBattleSummary {
  id: string;
  roomCode: string;
  subjectName: string;
  difficulty: string;
  questionCount: number;
  timerSeconds: number;
  status: string;
  isHost: boolean;
  participantCount: number;
  myScore: number;
  myRank: number | null;
  xpAwarded: number;
  createdAt: string;
}

export interface GroupBattleParticipantView {
  userId: string;
  displayName: string;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarStatus?: 'preset' | 'approved' | 'rejected' | null;
  isHost: boolean;
  isPlaying: boolean;
  score: number;
  correctCount: number;
  finalRank: number | null;
  /** The change to their XP: right answers and prize, minus what they put in. */
  xpAwarded: number;
  stake: number;
  answerXp: number;
  answeredCurrentRound: boolean;
  own: boolean;
}

export interface GroupBattleRoomView {
  id: string;
  roomCode: string;
  subjectId: string;
  subjectName: string;
  chapterName: string | null;
  difficulty: string;
  questionCount: number;
  timerSeconds: number;
  maxPlayers: number;
  status: string;
  hostParticipates: boolean;
  isHost: boolean;
  isPlaying: boolean;
  currentRound: number | null;
  roundDeadlineAt: string | null;
  revealUntil: string | null;
  preparationError: string | null;
  serverNow: string;
  answeredCount: number;
  playingCount: number;
  myChoice: number | null;
  question: {
    round: number;
    questionText: string;
    options: string[];
    correctIndex?: number;
    explanation?: string;
    source?: { title?: string; page?: number | null } | null;
  } | null;
  participants: GroupBattleParticipantView[];
  reviewQuestions: Array<{
    round: number;
    questionText: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    myChoice: number | null;
    source?: { title?: string; page?: number | null } | null;
  }>;
}

function generateRoomCode6() {
  return Array.from({ length: 6 }, () => GROUP_CODE_ALPHABET[randomInt(GROUP_CODE_ALPHABET.length)]).join('');
}

async function advanceGroupRoomClock(db: SupabaseClient, roomId: string) {
  const { data: room } = await db.from('group_battle_rooms').select('*').eq('id', roomId).maybeSingle();
  if (!room) return null;

  const nowMs = Date.now();
  if (room.status === 'waiting' && room.expires_at && Date.parse(room.expires_at) <= nowMs) {
    await db.from('group_battle_rooms').update({ status: 'expired', ended_at: new Date(nowMs).toISOString() }).eq('id', roomId);
    return;
  }

  if (room.status !== 'active' || room.current_round === null) return;

  const round = Number(room.current_round);
  if (!room.reveal_until) {
    const [{ count: playingCount }, { count: answeredCount }] = await Promise.all([
      db.from('group_battle_participants').select('user_id', { count: 'exact', head: true }).eq('room_id', roomId).eq('is_playing', true),
      db.from('group_battle_answers').select('user_id', { count: 'exact', head: true }).eq('room_id', roomId).eq('round', round),
    ]);
    const deadlinePassed = room.round_deadline_at ? Date.parse(room.round_deadline_at) <= nowMs : false;
    const allAnswered = (playingCount ?? 0) > 0 && (answeredCount ?? 0) >= (playingCount ?? 0);
    if (deadlinePassed || allAnswered) {
      const revealUntil = new Date(nowMs + REVEAL_MS).toISOString();
      await db
        .from('group_battle_rooms')
        .update({ reveal_until: revealUntil })
        .eq('id', roomId)
        .eq('current_round', round)
        .is('reveal_until', null);
    }
    return;
  }

  if (Date.parse(room.reveal_until) <= nowMs) {
    const nextRound = round + 1;
    if (nextRound >= Number(room.question_count)) {
      await db.rpc('finalize_group_battle', { p_room_id: roomId });
    } else {
      const nextStart = new Date(nowMs).toISOString();
      const nextDeadline = new Date(nowMs + Number(room.timer_seconds || 30) * 1000).toISOString();
      await db
        .from('group_battle_rooms')
        .update({
          current_round: nextRound,
          round_started_at: nextStart,
          round_deadline_at: nextDeadline,
          reveal_until: null,
        })
        .eq('id', roomId)
        .eq('current_round', round);
    }
  }
}

export async function listGroupBattles(context: StudentContext): Promise<GroupBattleSummary[]> {
  const { db, profile } = context;
  // Rooms everybody walked out of are settled here too, for servers without the database's own timer.
  await db.rpc('close_stale_group_battles');
  const { data: parts, error } = await db
    .from('group_battle_participants')
    .select(
      'room_id, score, final_rank, xp_awarded, is_host, room:group_battle_rooms!inner(id, room_code, difficulty, question_count, timer_seconds, status, created_at, subject:subjects(name))',
    )
    .eq('user_id', profile.id)
    .order('joined_at', { ascending: false })
    .limit(20);

  if (error || !parts) return [];

  const roomIds = parts.map((p) => String(p.room_id));
  const counts = new Map<string, number>();
  if (roomIds.length) {
    const { data: allParts } = await db
      .from('group_battle_participants')
      .select('room_id')
      .in('room_id', roomIds);
    for (const row of allParts ?? []) {
      const id = String(row.room_id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return parts.map((p) => {
    const room = p.room as unknown as {
      id: string;
      room_code: string;
      difficulty: string;
      question_count: number;
      timer_seconds: number;
      status: string;
      created_at: string;
      subject?: { name?: string } | null;
    };
    return {
      id: room.id,
      roomCode: room.room_code,
      subjectName: room.subject?.name ?? 'Subject',
      difficulty: room.difficulty,
      questionCount: room.question_count,
      timerSeconds: room.timer_seconds,
      status: room.status,
      isHost: Boolean(p.is_host),
      participantCount: counts.get(room.id) ?? 1,
      myScore: Number(p.score ?? 0),
      myRank: p.final_rank ?? null,
      xpAwarded: Number(p.xp_awarded ?? 0),
      createdAt: room.created_at,
    };
  });
}

export async function getGroupBattleState(
  context: StudentContext,
  roomId: string,
): Promise<GroupBattleRoomView> {
  const { db, profile } = context;
  await advanceGroupRoomClock(db, roomId);

  const [roomRes, partsRes] = await Promise.all([
    db
      .from('group_battle_rooms')
      .select('*, subject:subjects(name), chapter:units(name)')
      .eq('id', roomId)
      .maybeSingle(),
    db
      .from('group_battle_participants')
      .select('*')
      .eq('room_id', roomId)
      .order('score', { ascending: false })
      .order('joined_at', { ascending: true }),
  ]);

  if (roomRes.error || !roomRes.data) {
    throw new LearningError(404, 'Group quiz room was not found.');
  }

  const room = roomRes.data;
  const participants = partsRes.data ?? [];
  const me = participants.find((p) => p.user_id === profile.id);
  if (!me) {
    throw new LearningError(403, 'Join this room with its 6-character code first.');
  }
  // Only players who are really here when the bell rings put XP in the pot.
  if (['waiting', 'preparing'].includes(room.status) && Date.now() - Date.parse(me.last_seen_at) > HERE_MS) {
    await db.from('group_battle_participants').update({ last_seen_at: new Date().toISOString() }).eq('room_id', roomId).eq('user_id', profile.id);
  }

  const partIds = [...new Set(participants.map((p) => String(p.user_id)))];
  const { data: avatarRows } = partIds.length
    ? await db.from('profiles').select('id, avatar_key, avatar_url, avatar_status').in('id', partIds)
    : { data: [] };
  const avatarMap = new Map(
    (avatarRows ?? []).map((row) => [
      String(row.id),
      {
        avatarKey: row.avatar_key as string | null,
        avatarUrl: row.avatar_status === 'approved' ? (row.avatar_url as string | null) : null,
        avatarStatus: (row.avatar_status as 'preset' | 'approved' | 'rejected' | null) ?? 'preset',
      },
    ]),
  );

  const round = room.current_round !== null ? Number(room.current_round) : null;
  const [ansRes, questionRes, allQuestionsRes, myAnswersRes] = await Promise.all([
    round !== null
      ? db.from('group_battle_answers').select('user_id, choice').eq('room_id', roomId).eq('round', round)
      : Promise.resolve({ data: [] as Array<{ user_id: string; choice: number }> }),
    round !== null
      ? db.from('group_battle_questions').select('*').eq('room_id', roomId).eq('round', round).maybeSingle()
      : Promise.resolve({ data: null }),
    room.status === 'completed'
      ? db.from('group_battle_questions').select('*').eq('room_id', roomId).order('round', { ascending: true })
      : Promise.resolve({ data: [] }),
    room.status === 'completed'
      ? db.from('group_battle_answers').select('round, choice').eq('room_id', roomId).eq('user_id', profile.id)
      : Promise.resolve({ data: [] as Array<{ round: number; choice: number }> }),
  ]);

  const answeredSet = new Set((ansRes.data ?? []).map((a) => String(a.user_id)));
  const myRoundAns = (ansRes.data ?? []).find((a) => a.user_id === profile.id);
  const playingParticipants = participants.filter((p) => p.is_playing);
  const revealed = Boolean(room.reveal_until) || room.status === 'completed';

  const currentQuestion = questionRes.data
    ? {
        round: Number(questionRes.data.round),
        questionText: String(questionRes.data.question_text),
        options: Array.isArray(questionRes.data.options)
          ? (questionRes.data.options as string[])
          : [],
        ...(revealed
          ? {
              correctIndex: Number(questionRes.data.correct_index),
              explanation: String(questionRes.data.explanation || ''),
              source: (questionRes.data.source as { title?: string; page?: number | null } | null) ?? null,
            }
          : {}),
      }
    : null;

  const myAnswerMap = new Map((myAnswersRes.data ?? []).map((a) => [Number(a.round), Number(a.choice)]));
  const reviewQuestions =
    room.status === 'completed'
      ? (allQuestionsRes.data ?? []).map((q) => ({
          round: Number(q.round),
          questionText: String(q.question_text),
          options: Array.isArray(q.options) ? (q.options as string[]) : [],
          correctIndex: Number(q.correct_index),
          explanation: String(q.explanation || ''),
          myChoice: myAnswerMap.get(Number(q.round)) ?? null,
          source: (q.source as { title?: string; page?: number | null } | null) ?? null,
        }))
      : [];

  return {
    id: room.id,
    roomCode: room.room_code,
    subjectId: room.subject_id,
    subjectName: (room.subject as { name?: string } | null)?.name ?? 'Subject',
    chapterName: (room.chapter as { name?: string } | null)?.name ?? null,
    difficulty: room.difficulty,
    questionCount: Number(room.question_count),
    timerSeconds: Number(room.timer_seconds),
    maxPlayers: Number(room.max_players),
    status: room.status,
    hostParticipates: Boolean(room.host_participates),
    isHost: room.host_id === profile.id,
    isPlaying: Boolean(me.is_playing),
    currentRound: round,
    roundDeadlineAt: room.round_deadline_at ?? null,
    revealUntil: room.reveal_until ?? null,
    preparationError: room.preparation_error ?? null,
    serverNow: new Date().toISOString(),
    answeredCount: answeredSet.size,
    playingCount: playingParticipants.length,
    myChoice: myRoundAns ? Number(myRoundAns.choice) : null,
    question: currentQuestion,
    participants: participants.map((p) => {
      const av = avatarMap.get(String(p.user_id));
      return {
        userId: p.user_id,
        displayName: p.display_name || 'Student',
        avatarKey: av?.avatarKey ?? null,
        avatarUrl: av?.avatarUrl ?? null,
        avatarStatus: av?.avatarStatus ?? 'preset',
        isHost: Boolean(p.is_host),
        isPlaying: Boolean(p.is_playing),
        score: Number(p.score ?? 0),
        correctCount: Number(p.correct_count ?? 0),
        finalRank: p.final_rank ?? null,
        xpAwarded: Number(p.xp_awarded ?? 0),
        stake: Number(p.stake ?? 0),
        answerXp: Number(p.answer_xp ?? 0),
        answeredCurrentRound: answeredSet.has(p.user_id),
        own: p.user_id === profile.id,
      };
    }),
    reviewQuestions,
  };
}

export async function handleGroupBattleAction(
  context: StudentContext,
  input: Record<string, unknown>,
  signal: AbortSignal,
) {
  const { db, profile, paid } = context;
  const action = String(input.action ?? '');

  if (action === 'create') {
    if (!paid) {
      throw new LearningError(403, 'Hosting a group quiz room requires an active LOCKD+ subscription.', 'SUBSCRIPTION_REQUIRED');
    }
    const parsed = criteria({
      subject: input.subject,
      chapter: input.chapter || null,
      difficulty: input.difficulty,
      count: Number(input.count),
    });
    const effective = await getEffectiveStudentSemester(db, profile);
    if (!effective.allowedSubjectIds.has(parsed.subject)) {
      throw new LearningError(400, 'Choose a subject from your active semester.');
    }
    const timer = [15, 20, 30, 45, 60].includes(Number(input.timer)) ? Number(input.timer) : 30;
    const maxPlayers = Math.min(50, Math.max(MIN_GROUP, Number(input.maxPlayers || 30)));
    const hostParticipates = input.hostParticipates !== false;
    const requestId = uuid(input.requestId, 'request');
    if (hostParticipates) await requireStake(db, profile.id);

    await rateLimit(db, `group-battle-create:${profile.id}`, 20, 3600);

    const { data: existing } = await db
      .from('group_battle_rooms')
      .select('id, room_code')
      .eq('host_id', profile.id)
      .eq('request_id', requestId)
      .maybeSingle();
    if (existing) {
      return { id: existing.id, roomCode: existing.room_code };
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      const code = generateRoomCode6();
      const { data: room, error } = await db
        .from('group_battle_rooms')
        .insert({
          room_code: code,
          host_id: profile.id,
          host_participates: hostParticipates,
          subject_id: parsed.subject,
          chapter_id: parsed.chapter,
          difficulty: parsed.difficulty,
          question_count: parsed.count,
          timer_seconds: timer,
          max_players: maxPlayers,
          request_id: requestId,
        })
        .select('id, room_code')
        .single();
      if (error?.code === '23505') continue;
      if (error || !room) {
        console.error('group_battle_rooms insert failed', { code: error?.code, message: error?.message });
        throw new LearningError(503, 'Could not open the group quiz room.');
      }
      const { error: hostSeatError } = await db.from('group_battle_participants').insert({
        room_id: room.id,
        user_id: profile.id,
        display_name: studentDisplayName(profile),
        is_host: true,
        is_playing: hostParticipates,
      });
      if (hostSeatError) {
        console.error('group_battle_participants host seat insert failed', { code: hostSeatError.code, message: hostSeatError.message });
        await db.from('group_battle_rooms').delete().eq('id', room.id);
        throw new LearningError(503, 'Could not prepare your host lobby seat. Please retry.');
      }
      await logActivity(db, {
        userId: profile.id,
        feature: 'battle_arena',
        action: 'group_battle:create',
        status: 'completed',
        summary: `Hosted group room ${room.room_code} (${parsed.count}q ${parsed.difficulty})`,
        metadata: { roomId: room.id, roomCode: room.room_code, subjectId: parsed.subject },
      });
      return { id: room.id, roomCode: room.room_code };
    }
    throw new LearningError(503, 'Could not allocate a unique room code. Please retry.');
  }

  if (action === 'join') {
    const code = String(input.code ?? '').trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      throw new LearningError(400, 'Enter the 6-character group room code.');
    }
    const { data: room } = await db
      .from('group_battle_rooms')
      .select('id, status, max_players, host_id, host_participates, expires_at')
      .eq('room_code', code)
      .in('status', ['waiting', 'preparing', 'active'])
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (!room) {
      throw new LearningError(404, 'Group room not found or no longer accepting players.');
    }
    const { data: existingPart } = await db
      .from('group_battle_participants')
      .select('user_id')
      .eq('room_id', room.id)
      .eq('user_id', profile.id)
      .maybeSingle();
    if (!existingPart) {
      if (room.status !== 'waiting') {
        throw new LearningError(409, 'This group quiz has already started.');
      }
      const { count } = await db
        .from('group_battle_participants')
        .select('user_id', { count: 'exact', head: true })
        .eq('room_id', room.id);
      if ((count ?? 0) >= Number(room.max_players)) {
        throw new LearningError(409, 'This group room is full.');
      }
      await requireStake(db, profile.id);
      const { error: joinErr } = await db.from('group_battle_participants').insert({
        room_id: room.id,
        user_id: profile.id,
        display_name: studentDisplayName(profile),
        is_host: room.host_id === profile.id,
        is_playing: room.host_id === profile.id ? Boolean(room.host_participates) : true,
      });
      if (joinErr && joinErr.code !== '23505') {
        throw new LearningError(503, 'Could not join the group quiz room. Please retry.');
      }
      const { count: afterCount } = await db
        .from('group_battle_participants')
        .select('user_id', { count: 'exact', head: true })
        .eq('room_id', room.id);
      if ((afterCount ?? 0) > Number(room.max_players)) {
        await db.from('group_battle_participants').delete().eq('room_id', room.id).eq('user_id', profile.id);
        throw new LearningError(409, 'This group room is full.');
      }
    }
    return { id: room.id };
  }

  const roomId = uuid(input.roomId, 'room');

  if (action === 'start') {
    const { data: room } = await db.from('group_battle_rooms').select('*').eq('id', roomId).maybeSingle();
    if (!room || room.host_id !== profile.id) {
      throw new LearningError(403, 'Only the host can start the group quiz.');
    }
    if (room.status !== 'waiting') {
      return getGroupBattleState(context, roomId);
    }
    const { count: playingCount } = await db
      .from('group_battle_participants')
      .select('user_id', { count: 'exact', head: true })
      .eq('room_id', roomId)
      .eq('is_playing', true);
    if ((playingCount ?? 0) < MIN_GROUP) {
      throw new LearningError(409, `A group battle needs at least ${MIN_GROUP} players. Share the code and wait for the rest.`);
    }

    const { error: claimErr } = await db
      .from('group_battle_rooms')
      .update({ status: 'preparing', preparation_error: null })
      .eq('id', roomId)
      .eq('status', 'waiting');
    if (claimErr) throw new LearningError(409, 'Room is already preparing.');

    try {
      const cfg = criteria({
        subject: room.subject_id,
        chapter: room.chapter_id,
        difficulty: room.difficulty,
        count: room.question_count,
      });
      const { questions, operation, usedAi } = await buildBattleQuestionSet(db, room.host_id, cfg, roomId, signal);
      const rows = questions.map((q, roundIdx) => ({
        room_id: roomId,
        round: roundIdx,
        question_text: q.question,
        options: q.options,
        correct_index: q.correct,
        explanation: q.explanation,
        source: q.source,
      }));
      const { error: qErr } = await db.from('group_battle_questions').upsert(rows, { onConflict: 'room_id,round' });
      if (qErr) throw new LearningError(503, 'Could not save room questions. Please retry.');
      if (operation && usedAi) await operation.complete();

      const startMs = Date.now();
      const { error: actErr } = await db
        .from('group_battle_rooms')
        .update({
          status: 'active',
          started_at: new Date(startMs).toISOString(),
          current_round: 0,
          round_started_at: new Date(startMs).toISOString(),
          round_deadline_at: new Date(startMs + Number(room.timer_seconds) * 1000).toISOString(),
          reveal_until: null,
        })
        .eq('id', roomId);
      if (actErr) throw new LearningError(503, 'Could not start the group quiz cleanly.');
    } catch (err) {
      const msg = err instanceof LearningError ? err.message : 'Questions could not be prepared.';
      await db
        .from('group_battle_rooms')
        .update({ status: 'waiting', preparation_error: msg })
        .eq('id', roomId);
      throw err;
    }

    return getGroupBattleState(context, roomId);
  }

  if (action === 'answer') {
    const round = Number(input.round);
    const choice = Number(input.choice);
    if (!Number.isInteger(round) || round < 0 || !Number.isInteger(choice) || choice < 0 || choice > 3) {
      throw new LearningError(400, 'Select a valid option.');
    }
    const { data, error } = await db.rpc('submit_group_battle_answer', {
      p_room_id: roomId,
      p_user_id: profile.id,
      p_round: round,
      p_choice: choice,
    });
    if (error) throw new LearningError(400, error.message);
    if (data && typeof data === 'object' && !(data as { accepted?: boolean }).accepted) {
      const reason = String((data as { reason?: string }).reason ?? '');
      if (reason !== 'already_answered') {
        throw new LearningError(409, reason === 'deadline_passed' ? 'Time expired for this question.' : 'Round is already closed.');
      }
    }
    return getGroupBattleState(context, roomId);
  }

  if (action === 'next') {
    const { data: room } = await db.from('group_battle_rooms').select('*').eq('id', roomId).maybeSingle();
    if (!room || room.host_id !== profile.id) {
      throw new LearningError(403, 'Only the host can advance early.');
    }
    // XP is at stake, so the host can skip the wait after an answer, never the answering itself.
    if (room.status === 'active' && room.current_round !== null && room.reveal_until) {
      await db
        .from('group_battle_rooms')
        .update({ reveal_until: new Date(Date.now() - 1000).toISOString() })
        .eq('id', roomId)
        .eq('current_round', room.current_round);
    }
    return getGroupBattleState(context, roomId);
  }

  if (action === 'leave') {
    const { data: room } = await db.from('group_battle_rooms').select('host_id, status').eq('id', roomId).maybeSingle();
    if (!room || room.host_id === profile.id || room.status !== 'waiting') {
      throw new LearningError(409, 'You can only leave a room before it starts.');
    }
    await db.from('group_battle_participants').delete().eq('room_id', roomId).eq('user_id', profile.id);
    return { left: true };
  }

  if (action === 'cancel') {
    const { data: room } = await db.from('group_battle_rooms').select('host_id, status').eq('id', roomId).maybeSingle();
    if (!room || room.host_id !== profile.id) {
      throw new LearningError(403, 'Only the host can close this room.');
    }
    if (room.status === 'waiting') {
      await db.from('group_battle_rooms').update({ status: 'cancelled', ended_at: new Date().toISOString() }).eq('id', roomId);
    } else if (room.status === 'active') {
      throw new LearningError(409, 'The battle is running and everyone has XP in it. Finish it first.');
    }
    return getGroupBattleState(context, roomId);
  }

  void oneOf(action, ['create', 'join', 'leave', 'start', 'answer', 'next', 'cancel'], 'action');
  throw new LearningError(400, 'Unsupported action.');
}
