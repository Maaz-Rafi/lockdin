'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Loader2,
  Lock,
  Play,
  Trophy,
  Users,
} from 'lucide-react';
import { KahootChoices, QuizLockieBanner } from '@/components/arena/KahootChoices';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { button, card, field, hubFetch, Label, primary } from '@/components/hub/ui';
import { useLearningCatalog } from '@/components/learning/use-learning';
import { usePrivateSignal } from '@/components/updates/realtime';
import type { GroupBattleRoomView } from '@/lib/learning/group-battles';

const GROUP_API = '/api/student/group-battles';

export function CreateOrJoinGroupBattle() {
  const { data: course, error: courseError } = useLearningCatalog();
  const router = useRouter();
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [count, setCount] = useState('5');
  const [timer, setTimer] = useState('30');
  const [maxPlayers, setMaxPlayers] = useState('30');
  const [hostModeratesOnly, setHostModeratesOnly] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reqSigRef = useRef<{ sig: string; id: string } | null>(null);

  const selectedSubject = subject || course?.subjects[0]?.id || '';
  const formSig = `${selectedSubject}:${chapter}:${difficulty}:${count}:${timer}:${maxPlayers}:${hostModeratesOnly}`;

  const createRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !selectedSubject) return;
    if (course && !course.paid) {
      setError('Hosting a group quiz room requires an active LOCKD+ subscription.');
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
        subject: selectedSubject,
        chapter: chapter || null,
        difficulty,
        count: Number(count),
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

  const joinRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !joinCode.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await hubFetch<{ id: string }>(GROUP_API, {
        action: 'join',
        code: joinCode.trim().toUpperCase(),
      });
      router.push(`/arena/group/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join group room.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/arena" className={button}>
          Back to Battle Arena
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold text-[var(--accent-text)]">
          <Users size={14} aria-hidden="true" />
          2–30 Players · Live Podium XP
        </span>
      </div>

      <header className={card}>
        <h1 className="type-page-title text-[var(--text)]">Group Quiz Room</h1>
        <p className="mt-1 text-sm text-[var(--text-2)]">
          Host a live multiplayer quiz with a 6-character code, or enter a host&apos;s code to join. Top 3 earn 200 / 100 / 50 XP!
        </p>
      </header>

      {(error || courseError) && (
        <p role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger-text)]">
          {error || courseError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Join with 6-character code */}
        <section className={`${card} lg:col-span-5 space-y-4`}>
          <div>
            <h2 className="type-card-title text-[var(--text)]">Join with Room Code</h2>
            <p className="mt-1 text-xs text-[var(--text-2)]">
              Open to every approved student — no LOCKD+ pass needed to join a friend&apos;s room.
            </p>
          </div>
          <form onSubmit={joinRoom} className="space-y-3">
            <Label text="6-character host code">
              <input
                type="text"
                required
                maxLength={6}
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="e.g. K7M9QP"
                className={`${field} font-mono text-lg tracking-widest uppercase`}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
            </Label>
            <button type="submit" disabled={busy || joinCode.trim().length < 6} className={`${primary} w-full`}>
              {busy ? 'Joining…' : 'Join Group Room'}
            </button>
          </form>
        </section>

        {/* Host a new Group Room */}
        <section className={`${card} lg:col-span-7 space-y-4`}>
          <div>
            <h2 className="type-card-title text-[var(--text)]">Host Group Quiz</h2>
            <p className="mt-1 text-xs text-[var(--text-2)]">
              Semester-scoped questions from your current TAPMI curriculum.
            </p>
          </div>
          <form onSubmit={createRoom} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Label text="Subject">
                <select
                  className={field}
                  required
                  value={selectedSubject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setChapter('');
                  }}
                >
                  {(course?.subjects ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Label>

              <Label text="Chapter scope">
                <select className={field} value={chapter} onChange={(e) => setChapter(e.target.value)}>
                  <option value="">All published chapters</option>
                  {(course?.chapters ?? [])
                    .filter((c) => c.subject_id === selectedSubject)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.display_label?.trim() || c.unit_number} · {c.name}
                      </option>
                    ))}
                </select>
              </Label>

              <Label text="Difficulty">
                <select
                  className={field}
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                >
                  <option value="easy">Easy · Fundamentals</option>
                  <option value="medium">Medium · Application</option>
                  <option value="hard">Hard · Multi-step</option>
                </select>
              </Label>

              <Label text="Questions">
                <select className={field} value={count} onChange={(e) => setCount(e.target.value)}>
                  <option value="5">5 Questions</option>
                  <option value="10">10 Questions</option>
                  <option value="15">15 Questions</option>
                </select>
              </Label>

              <Label text="Seconds per question">
                <select className={field} value={timer} onChange={(e) => setTimer(e.target.value)}>
                  <option value="20">20 seconds</option>
                  <option value="30">30 seconds</option>
                  <option value="45">45 seconds</option>
                  <option value="60">60 seconds</option>
                </select>
              </Label>

              <Label text="Room capacity">
                <select className={field} value={maxPlayers} onChange={(e) => setMaxPlayers(e.target.value)}>
                  <option value="10">Up to 10 players</option>
                  <option value="20">Up to 20 players</option>
                  <option value="30">Up to 30 players</option>
                  <option value="50">Up to 50 players</option>
                </select>
              </Label>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 px-3.5 py-2.5 text-xs font-medium text-[var(--text)]">
              <input
                type="checkbox"
                checked={hostModeratesOnly}
                onChange={(e) => setHostModeratesOnly(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Host only moderates (uncheck to play &amp; compete with classmates)</span>
            </label>

            <button type="submit" disabled={busy || !selectedSubject} className={primary}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              <span>{busy ? 'Opening room…' : 'Open Group Room'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export function GroupBattleRoom({ roomId }: { roomId: string }) {
  const [state, setState] = useState<GroupBattleRoomView | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [pickedChoice, setPickedChoice] = useState<number | null>(null);
  const roundRef = useRef<number | null>(null);

  const loadRoom = useCallback(async () => {
    const start = Date.now();
    try {
      const next = await hubFetch<GroupBattleRoomView>(`${GROUP_API}?room=${encodeURIComponent(roomId)}`);
      setOffsetMs(Date.parse(next.serverNow) - (start + Date.now()) / 2);
      setState(next);
      setError('');
      if (next.currentRound !== roundRef.current) {
        roundRef.current = next.currentRound;
        setPickedChoice(next.myChoice);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Group room unavailable.');
    }
  }, [roomId]);

  const realtimeStatus = usePrivateSignal(
    state && ['waiting', 'preparing', 'active'].includes(state.status) ? `group_battle:${roomId}` : null,
    loadRoom,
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
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!state && !error) {
    return (
      <div className={`${card} mx-auto max-w-3xl py-12 text-center text-sm text-[var(--text-2)]`} role="status">
        Loading group quiz room…
      </div>
    );
  }

  const serverClock = nowMs + offsetMs;
  const deadlineMs = state?.roundDeadlineAt ? Date.parse(state.roundDeadlineAt) : null;
  const revealMs = state?.revealUntil ? Date.parse(state.revealUntil) : null;
  const revealed = Boolean(state?.revealUntil) || state?.status === 'completed';
  const secondsLeft =
    deadlineMs && !revealed
      ? Math.max(0, Math.ceil((deadlineMs - serverClock) / 1000))
      : revealMs
        ? Math.max(0, Math.ceil((revealMs - serverClock) / 1000))
        : 0;

  const playingRoster = (state?.participants ?? [])
    .filter((p) => p.isPlaying)
    .sort((a, b) => (a.finalRank ?? 999) - (b.finalRank ?? 999) || b.score - a.score);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/arena" className={button}>
          Back to Battle Arena
        </Link>
        {state && (
          <span className="text-xs font-medium text-[var(--text-2)]">
            {realtimeStatus === 'connected' ? 'Live room synced' : 'Auto-sync active'}
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {state && (
        <>
          <header className={`${card} flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="type-section-title text-[var(--text)]">{state.subjectName}</h1>
                <span className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--accent-text)]">
                  Code: {state.roomCode}
                </span>
              </div>
              <p className="mt-1 text-xs capitalize text-[var(--text-2)]">
                {state.chapterName ? `${state.chapterName} · ` : ''}
                {state.difficulty} · {state.questionCount} questions · {state.timerSeconds}s/q ·{' '}
                {state.playingCount} playing
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={button}
                onClick={() => {
                  void navigator.clipboard.writeText(state.roomCode).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  });
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Code copied' : 'Copy code'}</span>
              </button>
            </div>
          </header>

          {/* WAITING LOBBY */}
          {state.status === 'waiting' && (
            <section className={`${card} space-y-5`}>
              <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-5 text-center space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
                  Share this room code with friends
                </div>
                <div className="font-mono text-4xl sm:text-5xl font-black tracking-[0.25em] text-[var(--text)]">
                  {state.roomCode}
                </div>
                <p className="text-xs text-[var(--text-2)]">
                  Students can join via Battle Arena → Group Room Code before the host starts.
                </p>
              </div>

              {state.preparationError && (
                <p role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger-text)]">
                  {state.preparationError}
                </p>
              )}

              <div>
                <h2 className="mb-3 text-sm font-bold text-[var(--text)]">
                  Joined Players ({state.participants.length} / {state.maxPlayers})
                </h2>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {state.participants.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 px-3 py-2.5"
                    >
                      <StudentAvatar
                        name={p.displayName}
                        seed={p.userId}
                        avatarKey={p.avatarKey}
                        avatarUrl={p.avatarUrl}
                        avatarStatus={p.avatarStatus}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--text)]">
                          {p.displayName} {p.own && <span className="text-[var(--accent-text)]">(You)</span>}
                        </div>
                        <div className="text-[11px] text-[var(--text-2)]">
                          {p.isHost ? (p.isPlaying ? 'Host · Playing' : 'Host · Moderator') : 'Player'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {state.isHost ? (
                <div className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4">
                  <button
                    type="button"
                    disabled={busy || state.playingCount < 1}
                    onClick={() => void runAction({ action: 'start' })}
                    className={primary}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                    <span>
                      {busy
                        ? 'Preparing questions…'
                        : state.playingCount < 1
                          ? 'Need at least 1 player'
                          : state.playingCount === 1
                            ? 'Start Solo Quiz (1 player)'
                            : `Start Group Quiz (${state.playingCount} players)`}
                    </span>
                  </button>
                  {confirmClose ? (
                    <div role="alertdialog" aria-label="Confirm close room" className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-1.5 text-xs">
                      <span className="font-semibold text-[var(--text)]">Close this room?</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmClose(false);
                          void runAction({ action: 'cancel' });
                        }}
                        className="rounded-lg bg-[var(--danger)] px-2.5 py-1 font-semibold text-white"
                      >
                        Yes, close
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClose(false)}
                        className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)]"
                      >
                        Keep open
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmClose(true)}
                      className={button}
                    >
                      Close room
                    </button>
                  )}
                </div>
              ) : (
                <p role="status" className="text-sm font-medium text-[var(--text-2)]">
                  Waiting for the host to start the quiz…
                </p>
              )}
            </section>
          )}

          {state.status === 'preparing' && (
            <section className={`${card} flex items-center justify-center gap-3 py-10`} role="status">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
              <span className="text-sm font-semibold text-[var(--text)]">
                Lockie is preparing syllabus-verified questions for everyone…
              </span>
            </section>
          )}

          {/* ACTIVE QUESTION + REVEAL */}
          {state.status === 'active' && state.question && state.currentRound !== null && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <section className={`${card} lg:col-span-8 space-y-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-2)]">
                    Question {state.currentRound + 1} of {state.questionCount}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-2)] tabular-nums">
                      {state.answeredCount}/{state.playingCount} answered
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-mono text-xs font-bold tabular-nums ${
                        !revealed && secondsLeft <= 5
                          ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger-text)]'
                          : 'border-[var(--line)] bg-[var(--surface-2)] text-[var(--text)]'
                      }`}
                    >
                      <Clock size={13} aria-hidden="true" />
                      {revealed ? `Next in ${secondsLeft}s` : `${secondsLeft}s`}
                    </span>
                  </div>
                </div>

                <h2 className="text-lg font-bold leading-snug text-[var(--text)]">
                  {state.question.questionText}
                </h2>

                <KahootChoices
                  options={state.question.options}
                  selectedIndex={state.myChoice ?? pickedChoice}
                  correctIndex={state.question.correctIndex}
                  revealed={revealed}
                  disabled={busy || !state.isPlaying || state.myChoice !== null || secondsLeft <= 0}
                  onSelect={(choiceIdx) => {
                    if (!state.isPlaying || state.myChoice !== null) return;
                    setPickedChoice(choiceIdx);
                    void runAction({
                      action: 'answer',
                      round: state.currentRound,
                      choice: choiceIdx,
                    });
                  }}
                  testIdPrefix="group-option"
                />

                {!revealed && state.myChoice !== null && (
                  <p role="status" className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
                    <Lock size={14} aria-hidden="true" />
                    Answer locked! Waiting for classmates or timer…
                  </p>
                )}

                {revealed && (
                  <div className="space-y-3">
                    <QuizLockieBanner
                      mood={
                        !state.isPlaying
                          ? 'neutral'
                          : state.myChoice === state.question.correctIndex
                            ? 'correct'
                            : 'wrong'
                      }
                      title={
                        !state.isPlaying
                          ? 'Round revealed'
                          : state.myChoice === state.question.correctIndex
                            ? 'Spot on! Points added.'
                            : 'Check the explanation before the next round.'
                      }
                      subtitle={state.question.explanation}
                    />
                    {state.isHost && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'next' })}
                        className={primary}
                      >
                        {state.currentRound + 1 >= state.questionCount ? 'Show Final Podium' : 'Next Question Now'}
                      </button>
                    )}
                  </div>
                )}
              </section>

              <aside className={`${card} lg:col-span-4 space-y-3`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-3)]">
                  Live Standings
                </h3>
                <div className="space-y-1.5">
                  {playingRoster.slice(0, 10).map((p, idx) => (
                    <div
                      key={p.userId}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                        p.own ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] font-bold' : 'bg-[var(--surface-2)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-4 font-mono text-[var(--text-3)]">{idx + 1}</span>
                        <StudentAvatar
                          name={p.displayName}
                          seed={p.userId}
                          avatarKey={p.avatarKey}
                          avatarUrl={p.avatarUrl}
                          avatarStatus={p.avatarStatus}
                          size="xs"
                        />
                        <span className="truncate text-[var(--text)]">{p.own ? 'You' : p.displayName}</span>
                        {p.answeredCurrentRound && !revealed && (
                          <Check size={12} className="shrink-0 text-[var(--success)]" aria-label="Answered" />
                        )}
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[var(--accent-text)]">
                        {p.score}
                      </span>
                    </div>
                  ))}
                </div>
              </aside>
            </div>
          )}

          {/* FINAL PODIUM & GLOBAL XP AWARDS */}
          {state.status === 'completed' && (
            <section className={`${card} space-y-6`}>
              <QuizLockieBanner
                mood="celebrating"
                title="Group Quiz Complete! Podium & Global XP awarded."
                subtitle="XP has been posted straight to LOCKD.IN's all-time global leaderboard."
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {playingRoster.slice(0, 3).map((p) => (
                  <div
                    key={p.userId}
                    className={`rounded-2xl border p-4 text-center space-y-1.5 ${
                      p.finalRank === 1
                        ? 'border-[#D89E00] bg-[#D89E00]/12'
                        : p.own
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--line)] bg-[var(--surface-2)]/60'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--text)]">
                      <Crown size={12} className="text-[var(--accent)]" aria-hidden="true" />
                      Rank #{p.finalRank ?? 1}
                    </div>
                    <div className="flex justify-center pt-1">
                      <StudentAvatar
                        name={p.displayName}
                        seed={p.userId}
                        avatarKey={p.avatarKey}
                        avatarUrl={p.avatarUrl}
                        avatarStatus={p.avatarStatus}
                        size="md"
                        goldRing={p.finalRank === 1}
                      />
                    </div>
                    <div className="text-base font-bold text-[var(--text)] truncate">
                      {p.displayName} {p.own && <span className="text-xs text-[var(--accent-text)]">(You)</span>}
                    </div>
                    <div className="font-mono text-xl font-black text-[var(--text)] tabular-nums">
                      {p.score} pts
                    </div>
                    <div className="text-xs font-bold text-[var(--accent-text)]">+{p.xpAwarded} Global XP</div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[var(--line)]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--line)] bg-[var(--surface-2)]/50 text-xs text-[var(--text-2)]">
                    <tr>
                      <th className="p-3">Rank</th>
                      <th className="p-3">Player</th>
                      <th className="p-3 text-right">Correct</th>
                      <th className="p-3 text-right">Score</th>
                      <th className="p-3 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {playingRoster.map((p) => (
                      <tr key={p.userId} className={p.own ? 'bg-[var(--accent-soft)]/60 font-semibold' : ''}>
                        <td className="p-3 font-mono tabular-nums">#{p.finalRank ?? '—'}</td>
                        <td className="p-3">{p.own ? `${p.displayName} (You)` : p.displayName}</td>
                        <td className="p-3 text-right font-mono tabular-nums">
                          {p.correctCount}/{state.questionCount}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums">{p.score}</td>
                        <td className="p-3 text-right font-mono font-bold text-[var(--accent-text)] tabular-nums">
                          +{p.xpAwarded}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {state.reviewQuestions.length > 0 && (
                <div className="space-y-3 pt-2">
                  <h2 className="type-card-title flex items-center gap-2 text-[var(--text)]">
                    <Trophy size={16} className="text-[var(--accent)]" aria-hidden="true" />
                    Answer Review &amp; Sources
                  </h2>
                  {state.reviewQuestions.map((q) => (
                    <article key={q.round} className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/40 p-4 space-y-1.5">
                      <h3 className="text-sm font-bold text-[var(--text)]">
                        {q.round + 1}. {q.questionText}
                      </h3>
                      <p className="text-xs font-semibold text-[#26890C]">
                        Correct answer: {q.options[q.correctIndex]}
                      </p>
                      {q.myChoice !== null && (
                        <p className="text-xs text-[var(--text-2)]">
                          Your answer: {q.options[q.myChoice]}
                        </p>
                      )}
                      {q.explanation && <p className="text-xs text-[var(--text-2)] leading-relaxed">{q.explanation}</p>}
                    </article>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <Link href="/leaderboard" className={primary}>
                  View Global Leaderboard
                </Link>
                <Link href="/arena/group" className={button}>
                  Host / Join Another Group Quiz
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
