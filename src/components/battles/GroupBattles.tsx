'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, Check, Coins, Loader2, Users } from 'lucide-react';
import { KahootChoices } from '@/components/arena/KahootChoices';
import {
  Arena, ArenaTabs, Below, ChipPicker, CopyCode, Face, LevelPicker, LockieSays, OpponentPicker, Panel, RoundDots, RoundPicker, Scoreboard,
  Shout, Stage, SureButton, Trouble, arena, shortName, useMe, useTopOn, type Level,
} from '@/components/arena/FightNight';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { hubFetch } from '@/components/hub/ui';
import { useLearningCatalog } from '@/components/learning/use-learning';
import { usePrivateSignal } from '@/components/updates/realtime';
import { arenaLine } from '@/lib/arena-poster.mjs';
import type { GroupBattleParticipantView, GroupBattleRoomView } from '@/lib/learning/group-battles';
import { place } from './Battles';
import { CodeJoin } from './CodeJoin';
import { NeedXp, PotRules, Xp, XpReceipt } from './Pot';
import { useStudent } from '@/components/auth/StudentProvider';
import { BATTLE_XP, MIN_GROUP, STAKE, signed } from '@/lib/xp/pot.mjs';

const GROUP_API = '/api/student/group-battles';

const Player = ({ who, className = '' }: { who: GroupBattleParticipantView; className?: string }) => (
  <span className={`${arena.pic} ${className}`}>
    <StudentAvatar name={who.displayName} seed={who.userId} avatarKey={who.avatarKey} avatarUrl={who.avatarUrl} avatarStatus={who.avatarStatus} square />
  </span>
);

const fighter = (who: GroupBattleParticipantView) => ({
  name: shortName(who.displayName), seed: who.userId,
  avatar: { avatarKey: who.avatarKey, avatarUrl: who.avatarUrl, avatarStatus: who.avatarStatus },
});

export function CreateOrJoinGroupBattle() {
  const { data: course, error: courseError } = useLearningCatalog();
  const me = useMe();
  const { xp } = useStudent();
  const short = xp !== null && xp < STAKE;
  const router = useRouter();
  const [chosen, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [difficulty, setDifficulty] = useState<Level>('medium');
  const [count, setCount] = useState(5);
  const [timer, setTimer] = useState('30');
  const [maxPlayers, setMaxPlayers] = useState('30');
  const [hostModeratesOnly, setHostModeratesOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reqSigRef = useRef<{ sig: string; id: string } | null>(null);

  const subject = chosen || course?.subjects[0]?.id || '';
  const formSig = `${subject}:${chapter}:${difficulty}:${count}:${timer}:${maxPlayers}:${hostModeratesOnly}`;

  const createRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !subject) return;
    if (course && !course.paid) {
      setError('Hosting a group room needs LOCKD+. Joining one is free.');
      return;
    }
    setBusy(true);
    setError('');
    const requestId =
      reqSigRef.current?.sig === formSig ? reqSigRef.current.id : crypto.randomUUID();
    reqSigRef.current = { sig: formSig, id: requestId };
    try {
      const res = await hubFetch<{ id: string; roomCode: string }>(GROUP_API, {
        action: 'create',
        requestId,
        subject,
        chapter: chapter || null,
        difficulty,
        count: count,
        timer: Number(timer),
        maxPlayers: Number(maxPlayers),
        hostParticipates: !hostModeratesOnly,
      });
      reqSigRef.current = null;
      router.push(`/arena/group/${res.id}`);
    } catch (err) {
      reqSigRef.current = null;
      setError(err instanceof Error ? err.message : 'Could not create group room.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Arena>
      <h1 className="sr-only">Group Quiz Room</h1>
      <Stage active="group"><Shout me={me} lines={['Bring the', 'whole class']} /></Stage>
      <Below>
        <Trouble text={error || courseError} />
        {short && <NeedXp xp={xp} />}
        <div className={arena.pairWide}>
          <CodeJoin paid={course?.paid} title="Got a room code?" />
          <PotRules kind="group" level={course?.paid ? difficulty : undefined} />
        </div>
        {course && !course.paid ? (
          <Panel title="Hosting needs LOCKD+">
            <div className="grid gap-4">
              <p>Anyone can join a room for free. Opening one, with fresh questions from your syllabus, comes with LOCKD+.</p>
              <Link className={`${arena.cta} ${arena.small} justify-self-start`} href="/subscription-required">Get LOCKD+</Link>
            </div>
          </Panel>
        ) : (
          <form onSubmit={createRoom} className="grid gap-4">
            <OpponentPicker
              title="Host your own" subjects={course?.subjects ?? []} subject={subject} disabled={busy}
              onSubject={(id) => { setSubject(id); setChapter(''); }}
              chapters={(course?.chapters ?? []).filter((item) => item.subject_id === subject)} chapter={chapter} onChapter={setChapter}
            />
            <div className={arena.two}>
              <LevelPicker value={difficulty} onChange={setDifficulty} disabled={busy} pays={BATTLE_XP} />
              <RoundPicker value={count} onChange={setCount} disabled={busy} />
            </div>
            <div className={arena.panel}>
              <div className={arena.options}>
                <ChipPicker title="Time per round" value={timer} onChange={setTimer} options={['20', '30', '45', '60'].map((value) => ({ value, label: `${value} seconds` }))} />
                <ChipPicker title="How many people?" value={maxPlayers} onChange={setMaxPlayers} options={['10', '20', '30', '50'].map((value) => ({ value, label: `Up to ${value}` }))} />
              </div>
              <label className={`${arena.check} mt-4`}>
                <input type="checkbox" checked={hostModeratesOnly} onChange={(event) => setHostModeratesOnly(event.target.checked)} />
                I am only hosting, not playing
              </label>
            </div>
            <button type="submit" disabled={busy || !subject || (short && !hostModeratesOnly)} className={arena.cta} aria-busy={busy}>
              {busy ? <Loader2 className="animate-spin" size={32} aria-hidden="true" /> : <Users size={32} strokeWidth={2.6} aria-hidden="true" />}
              <span aria-live="polite">{busy ? 'Opening the room' : 'Open the room'}</span>
            </button>
          </form>
        )}
      </Below>
    </Arena>
  );
}

export function GroupBattleRoom({ roomId }: { roomId: string }) {
  const [state, setState] = useState<GroupBattleRoomView | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickedChoice, setPickedChoice] = useState<number | null>(null);
  const [rounds, setRounds] = useState<Record<number, boolean>>({});
  const roundRef = useRef<number | null>(null);
  const router = useRouter();

  const entered = useRef<{ round: number; score: number } | null>(null);

  const apply = useCallback((next: GroupBattleRoomView) => {
    setState(next);
    setError('');
    const { currentRound: round, question, myChoice, isPlaying } = next;
    const score = next.participants.find((p) => p.own)?.score ?? 0;
    const before = entered.current;
    if (isPlaying && round !== null) {
      if (question?.correctIndex !== undefined) {
        setRounds((seen) => (round in seen ? seen : { ...seen, [round]: myChoice === question.correctIndex }));
      }
      if (before?.round !== round) {
        // The host can skip the reveal, but the score still tells who got the round.
        if (before && round === before.round + 1) setRounds((seen) => (before.round in seen ? seen : { ...seen, [before.round]: score > before.score }));
        entered.current = { round, score };
      }
    }
    if (round !== roundRef.current) {
      roundRef.current = round;
      setPickedChoice(myChoice);
    }
  }, []);

  const loadRoom = useCallback(async () => {
    const start = Date.now();
    try {
      const next = await hubFetch<GroupBattleRoomView>(`${GROUP_API}?room=${encodeURIComponent(roomId)}`);
      setOffsetMs(Date.parse(next.serverNow) - (start + Date.now()) / 2);
      apply(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group room unavailable.');
    }
  }, [roomId, apply]);

  const realtimeStatus = usePrivateSignal(
    state && ['waiting', 'preparing', 'active'].includes(state.status) ? `group_battle:${roomId}` : null,
    () => void loadRoom(),
  );

  useEffect(() => {
    const t = window.setTimeout(() => void loadRoom(), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadRoom();
    }, state?.status === 'active' || state?.status === 'waiting' || state?.status === 'preparing' ? 2500 : 12000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(timer);
    };
  }, [loadRoom, state?.status]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (state?.status === 'completed') {
      window.dispatchEvent(new Event('student-xp-changed'));
    }
  }, [state?.status]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await hubFetch<GroupBattleRoomView>(GROUP_API, { roomId, ...payload });
      apply(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    try {
      await hubFetch(GROUP_API, { roomId, action: 'leave' });
      router.push('/arena/group');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave the room.');
      setBusy(false);
    }
  };

  useTopOn(`${state?.status} ${state?.currentRound}`);
  const lost = (
    <Link className={`${arena.quiet} justify-self-start`} href="/arena/group">Back to group rooms</Link>
  );
  if (!state) {
    return (
      <Arena>
        <h1 className="sr-only">Group Quiz Room</h1>
        <Stage compact><ArenaTabs active="group" /></Stage>
        <Below narrow>
          <Trouble text={error} />
          {error ? lost : <p role="status" className={arena.wait}><Face mood="idle" />Finding your room</p>}
        </Below>
      </Arena>
    );
  }

  const serverClock = nowMs + offsetMs;
  const deadlineMs = state.roundDeadlineAt ? Date.parse(state.roundDeadlineAt) : null;
  const revealMs = state.revealUntil ? Date.parse(state.revealUntil) : null;
  const revealed = Boolean(state.revealUntil) || state.status === 'completed';
  const secondsLeft =
    deadlineMs && !revealed
      ? Math.max(0, Math.ceil((deadlineMs - serverClock) / 1000))
      : revealMs
        ? Math.max(0, Math.ceil((revealMs - serverClock) / 1000))
        : 0;

  const playingRoster = state.participants
    .filter((p) => p.isPlaying)
    .sort((a, b) => (a.finalRank ?? 999) - (b.finalRank ?? 999) || b.score - a.score);
  const mine = playingRoster.find((p) => p.own);
  const pot = playingRoster.reduce((sum, p) => sum + p.stake, 0);
  const rules = `${state.chapterName ? state.chapterName + ', ' : ''}${state.difficulty}, ${state.questionCount} rounds, ${state.timerSeconds}s each`;

  if (state.status === 'active' && state.question && state.currentRound !== null) {
    const round = state.currentRound;
    const left = mine ?? playingRoster[0];
    const right = playingRoster.find((p) => p !== left);
    const best = Math.max(1, ...playingRoster.map((p) => p.score));
    const rank = (who?: GroupBattleParticipantView) => (who ? place(playingRoster.filter((p) => p.score > who.score).length + 1) : '');
    const correct = state.myChoice !== null && state.myChoice === state.question.correctIndex;
    const missing = state.playingCount - state.answeredCount;
    const line = !state.isPlaying
      ? revealed ? 'That is the answer. Watch the faces.' : `${state.answeredCount} of ${state.playingCount} have answered.`
      : revealed
        ? arenaLine(correct ? 'right' : state.myChoice === null ? 'late' : 'wrong', round)
        : state.myChoice !== null
          ? missing > 0 ? `Locked. ${missing} ${missing === 1 ? 'person is' : 'people are'} still sweating.` : 'Everyone is in. Nobody breathe.'
          : 'First tap counts, so read before you poke.';
    return (
      <Arena>
        <h1 className="sr-only">{state.subjectName} group quiz</h1>
        <Stage compact>
          <Scoreboard
            label="Top of the room" hot={!revealed && secondsLeft <= 5}
            left={{ who: left && fighter(left), badge: '?', name: left ? shortName(left.displayName) : 'Nobody', points: left?.score ?? 0, share: (left?.score ?? 0) / best, info: rank(left) }}
            right={{ who: right && fighter(right), badge: '?', name: right ? shortName(right.displayName) : 'Just you', points: right?.score ?? 0, share: (right?.score ?? 0) / best, info: rank(right) }}
            middle={<span aria-label={revealed ? `Next round in ${secondsLeft} seconds` : `${secondsLeft} seconds remaining`}>{revealed ? <Bell size={48} aria-hidden="true" /> : secondsLeft}</span>}
          />
        </Stage>
        <Below>
          <div className={arena.side2}>
            <div className={arena.match}>
              <div className={arena.roundTop}>
                <span className={arena.roundName}>Round {round + 1} of {state.questionCount}</span>
                <span className={arena.potNow}><Coins size={18} aria-hidden="true" /> {pot ? `${pot} XP in the pot` : 'Just for fun'}</span>
                <RoundDots total={state.questionCount} current={round} results={Array.from({ length: state.questionCount }, (_, index) => rounds[index])} />
              </div>
              <h2 className={arena.question}>{state.question.questionText}</h2>
              <KahootChoices
                options={state.question.options}
                selectedIndex={state.myChoice ?? pickedChoice}
                correctIndex={state.question.correctIndex}
                revealed={revealed}
                locked={state.myChoice !== null}
                disabled={busy || !state.isPlaying || state.myChoice !== null || secondsLeft <= 0}
                onSelect={(choiceIdx) => {
                  if (!state.isPlaying || state.myChoice !== null) return;
                  setPickedChoice(choiceIdx);
                  void runAction({ action: 'answer', round: state.currentRound, choice: choiceIdx });
                }}
                testIdPrefix="group-option"
              />
              <Trouble text={error} />
              <div className={arena.foot}>
                <LockieSays mood={!state.isPlaying ? 'pointing' : revealed ? (correct ? 'thumbsup' : 'concerned') : state.myChoice !== null ? 'smirk' : 'focused'}>
                  <p>{line}</p>
                  {revealed && <><p>{state.question.explanation}</p><small>Next round in {secondsLeft}s</small></>}
                </LockieSays>
                {revealed && state.isHost && (
                  <button type="button" disabled={busy} onClick={() => void runAction({ action: 'next' })} className={`${arena.cta} ${arena.mid}`}>
                    {round + 1 >= state.questionCount ? 'Show the podium' : 'Next round'}
                  </button>
                )}
              </div>
            </div>
            <Panel title="Live standings" extra={<span className={arena.soft}>{state.answeredCount} of {state.playingCount} in</span>}>
              <ol className={arena.table}>
                {playingRoster.slice(0, 10).map((p, index) => (
                  <li key={p.userId} data-me={p.own}>
                    <span>{index + 1}</span>
                    <Player who={p} />
                    <em>{p.own ? 'You' : p.displayName}</em>
                    {p.answeredCurrentRound && !revealed && <Check size={16} strokeWidth={3} aria-label="Answered" />}
                    <b>{p.score}</b>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </Below>
      </Arena>
    );
  }

  if (state.status === 'completed') {
    const top = playingRoster.slice(0, 3);
    const myRank = mine?.finalRank ?? null;
    const winners = playingRoster.map((p) => ({ name: p.own ? 'You' : shortName(p.displayName), won: p.xpAwarded - p.answerXp + p.stake })).filter((p) => p.won > 0);
    const paidOut = playingRoster.some((p) => p.correctCount > 0 && p.stake > 0)
      ? `It went to ${winners.map((p) => `${p.name} (${p.won})`).join(', ')}.` : 'Nobody got one right, so everyone got their XP back.';
    return (
      <Arena>
        <h1 className="sr-only">Group quiz results</h1>
        <Stage>
          <div className={arena.podium}>
            {[top[1], top[0], top[2]].map((p) => p && (
              <div key={p.userId} data-place={top.indexOf(p) + 1}>
                <Player who={p} className={p === top[0] ? arena.crowned : ''} />
                <b>{p.own ? 'You' : shortName(p.displayName)}</b>
                <p><strong>{p.finalRank ?? top.indexOf(p) + 1}</strong>{p.score} points<span>{signed(p.xpAwarded)} XP</span></p>
              </div>
            ))}
          </div>
        </Stage>
        <Below narrow>
          <Trouble text={error} />
          {mine && (
            <XpReceipt
              slip={{ stake: mine.stake, prize: mine.xpAwarded - mine.answerXp + mine.stake, answers: mine.answerXp, total: mine.xpAwarded }}
              note={!pot ? 'There was no pot this time, so only right answers paid.'
                : !mine.stake ? `Your XP was not in this pot of ${pot}: you were away when it started, or you hit the daily loss limit. So this one was for fun.`
                : `${pot / STAKE} people put in ${STAKE} each, so the pot was ${pot} XP. ${paidOut}`}
            />
          )}
          <LockieSays mood={myRank === null ? 'happy' : myRank === 1 ? 'hyped' : myRank <= 3 ? 'smirk' : 'talking'} live={false}>
            {myRank === null ? 'Good hosting. Nobody threw a chair.' : myRank === 1 ? 'You ate and left no crumbs. The whole room saw it.'
              : myRank <= 3 && playingRoster.length <= 3 ? `${place(myRank)} of ${playingRoster.length}. Technically a podium.`
              : myRank <= 3 ? `${place(myRank)} place. On the podium, which is more than the rest can say.` : `${place(myRank)} place. We do not talk about it, we run it back.`}
          </LockieSays>
          <div className={arena.ready}>
            <Link href="/arena/group" className={arena.cta}>Run another</Link>
            <Link href="/leaderboard" className={`${arena.cta} ${arena.plain}`}>See the leaderboard</Link>
          </div>
          <Panel title="Everyone">
            <div className="overflow-x-auto">
              <table className={arena.scores}>
                <thead><tr><th>Rank</th><th>Player</th><th>Right</th><th>Score</th><th>XP</th></tr></thead>
                <tbody>
                  {playingRoster.map((p) => (
                    <tr key={p.userId} data-me={p.own}>
                      <td>{p.finalRank ?? '-'}</td>
                      <td>{p.own ? `${p.displayName} (you)` : p.displayName}</td>
                      <td>{p.correctCount} of {state.questionCount}</td>
                      <td>{p.score}</td>
                      <td><Xp value={p.xpAwarded} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          {state.reviewQuestions.length > 0 && (
            <Panel title="Every answer">
              {state.reviewQuestions.map((q) => (
                <article key={q.round} className={arena.review}>
                  <h3>{q.round + 1}. {q.questionText}</h3>
                  <p className={arena.good}>Right answer: {q.options[q.correctIndex]}</p>
                  {state.isPlaying && q.myChoice !== q.correctIndex && <p className={arena.bad}>{q.myChoice === null ? 'You ran out of time' : `You said: ${q.options[q.myChoice]}`}</p>}
                  {q.explanation && <p>{q.explanation}</p>}
                </article>
              ))}
            </Panel>
          )}
        </Below>
      </Arena>
    );
  }

  const open = state.status === 'waiting';
  return (
    <Arena>
      <h1 className="sr-only">{state.subjectName} group room</h1>
      <Stage active="group">
        <div className={arena.gate}>
          {open ? <><p>Join with this code</p><CopyCode code={state.roomCode} /></> : <p>{state.status === 'preparing' ? 'Everyone in. Starting soon.' : 'This room is closed'}</p>}
        </div>
      </Stage>
      <Below narrow>
        <Trouble text={error || state.preparationError} />
        {state.status === 'preparing' ? (
          <p role="status" className={arena.wait}><Face mood="thinking" /><span className="flex items-center gap-2"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Lockie is writing the questions for everyone</span></p>
        ) : !open ? lost : (
          <>
            <Panel title={state.subjectName} extra={<span className={arena.live} data-on={realtimeStatus === 'connected'}>{realtimeStatus === 'connected' ? 'Live' : 'Refreshing every few seconds'}</span>}>
              <p className={`${arena.soft} first-letter:uppercase`}>{rules}</p>
            </Panel>
            <Panel title={`In the room: ${state.participants.length} of ${state.maxPlayers}`}>
              <ul className={arena.crowd}>
                {state.participants.map((p) => (
                  <li key={p.userId}>
                    <Player who={p} />
                    <div>{p.own ? 'You' : p.displayName}<small>{p.isHost ? (p.isPlaying ? 'Host, playing' : 'Host') : 'In'}</small></div>
                  </li>
                ))}
              </ul>
            </Panel>
            {state.isHost ? (
              <div className={arena.ready}>
                <button type="button" disabled={busy || state.playingCount < MIN_GROUP} onClick={() => void runAction({ action: 'start' })} className={arena.cta}>
                  {busy ? <Loader2 className="animate-spin" size={30} aria-hidden="true" /> : <Bell size={30} strokeWidth={2.6} aria-hidden="true" />}
                  {busy ? 'Preparing questions' : state.playingCount < MIN_GROUP ? `${MIN_GROUP - state.playingCount} more to start` : `Ring the bell (${state.playingCount} players)`}
                </button>
                <SureButton label="Close room" question="Close this room for everyone?" yes="Yes, close" disabled={busy} onYes={() => void runAction({ action: 'cancel' })} />
              </div>
            ) : (
              <>
                <LockieSays mood="hyped">You are in. {state.playingCount < MIN_GROUP ? `We need ${MIN_GROUP - state.playingCount} more, so drag your friends here.` : `The host rings the bell, and your ${STAKE} XP goes in the pot. Stay on this page.`}</LockieSays>
                <SureButton label="Leave room" question="Leave before it starts? Your XP stays with you." yes="Leave" disabled={busy} onYes={() => void leave()} />
              </>
            )}
            <PotRules kind="group" players={state.playingCount} level={state.difficulty} />
          </>
        )}
      </Below>
    </Arena>
  );
}
