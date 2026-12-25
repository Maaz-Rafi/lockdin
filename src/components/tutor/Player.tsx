'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Check, ChevronRight, CirclePlay, ListTree, LoaderCircle, Lock, LogOut, Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX, X,
} from 'lucide-react';
import { FIXED_LINES } from '@/lib/tutor/lesson.mjs';
import type { Beat, SessionState, Show, TopicProgress, TutorDoubt, TutorSession, TutorTopic } from '@/lib/tutor/types';
import { ThemeToggle } from '@/components/theme/ThemeProvider';
import { askDoubt, pictureUrl, saveBoard, voiceUrl } from './api';
import { Board, type Block, type BoardHandle } from './Board';
import { useVoice } from './useVoice';
import styles from './tutor.module.css';

type Step = {
  key: string;
  say: string;
  mood: string;
  url: string | null;
  show?: Show;
  picture?: string | null;
  point?: Beat['point'];
  tone?: 'doubt' | 'again';
  label?: string;
  /** The lesson line this step is, or comes after. */
  at: number;
  lesson?: boolean;
};
type Phase =
  | { name: 'start' }
  | { name: 'lesson' }
  | { name: 'thinking' }
  | { name: 'answered'; error?: string }
  | { name: 'quiz'; n: number; wrong: number[]; right?: boolean; busy?: boolean }
  | { name: 'done'; right: number; total: number };

const SPEEDS = [1, 1.25, 1.5, 0.8];
const CHIPS = [
  ['simpler', 'Explain simpler'],
  ['example', 'Real example'],
  ['exam', 'What to write in exam'],
] as const;
const PRAISE = ['Correct!', 'Ate that.', 'Too easy for you.', 'Exactly.'];

const lessonSteps = (topic: TutorTopic, preview: boolean): Step[] =>
  topic.lesson.beats.map((beat, i) => ({
    key: `b${i}`, say: beat.say, mood: beat.mood, show: beat.show, point: beat.point, at: i, lesson: true,
    url: voiceUrl({ topic: topic.id, ref: `b${i}`, ...(preview ? { preview: '1' } : {}) }, beat.say, topic.voice),
    picture: pictureUrl(beat.show, topic.id, `b${i}`, preview),
  }));

const doubtSteps = (doubt: TutorDoubt): Step[] => {
  const drawn = doubt.beats.some((beat) => beat.show);
  return doubt.beats.map((beat, i) => ({
    key: `d-${doubt.id || 'now'}-${i}-${doubt.after}`, say: beat.say, mood: beat.mood, at: doubt.after, tone: 'doubt',
    show: beat.show ?? (!drawn && i === 0 ? { t: 'note', text: beat.say } : undefined),
    label: i === 0 ? `You asked: ${doubt.question}` : undefined,
    url: doubt.id ? voiceUrl({ doubt: doubt.id, ref: `d${i}` }, beat.say) : null,
  }));
};

const withDoubts = (steps: Step[], doubts: TutorDoubt[]) => {
  const out = [...steps];
  for (const doubt of doubts) {
    const last = out.findLastIndex((step) => step.at <= doubt.after);
    out.splice(last + 1, 0, ...doubtSteps(doubt));
  }
  return out;
};

/** The board of a topic as it stood after `beat` lines, doubts included. */
const openAt = (topic: TutorTopic, beat: number, doubts: TutorDoubt[], preview: boolean) => {
  const steps = withDoubts(lessonSteps(topic, preview), doubts);
  const from = steps.findIndex((step) => step.lesson && step.at >= beat);
  const reached = from < 0 ? steps.length : from;
  return { steps, reached, inked: new Set(steps.slice(0, reached).flatMap((step) => [step.key, `${step.key}-ring`])) };
};

const chime = async (big: boolean) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { default: confetti } = await import('canvas-confetti');
  void confetti({ particleCount: big ? 160 : 60, spread: big ? 100 : 60, origin: { y: 0.75 }, colors: ['#FF9F1C', '#4F7391', '#2FA67A', '#FFEACC'], zIndex: 60 });
};

export function Player({ session, resumed, preview = false, onExit }: {
  session: TutorSession;
  resumed: boolean;
  preview?: boolean;
  onExit: () => void;
}) {
  const voice = useVoice();
  const board = useRef<BoardHandle>(null);
  const dock = useRef<HTMLDivElement>(null);
  const progress = useRef<Record<string, TopicProgress>>({ ...session.state.topics });
  const answers = useRef<Record<string, TutorDoubt[]>>({ ...session.doubts });
  const [first] = useState(() => {
    const current = session.topics.findIndex((topic) => topic.id === session.state.current && !topic.locked);
    return current >= 0 ? current : Math.max(0, session.topics.findIndex((topic) => !topic.locked));
  });

  const [index, setIndex] = useState(first);
  const topic = session.topics[index];
  // The saved position is read once per topic, when it is opened.
  const [opening] = useState(() => openAt(session.topics[first], session.state.topics?.[session.topics[first].id]?.beat ?? 0, session.doubts[session.topics[first].id] ?? [], preview));
  const [steps, setSteps] = useState<Step[]>(opening.steps);
  const [cursor, setCursor] = useState(opening.reached);
  const [shown, setShown] = useState(opening.reached);
  const [inked, setInked] = useState<ReadonlySet<string>>(opening.inked);
  const [phase, setPhase] = useState<Phase>({ name: 'start' });
  const [line, setLine] = useState({ text: resumed ? 'Look who is back. Your board is exactly how you left it.' : '', mood: 'happy' });
  const [heard, setHeard] = useState(0);
  const [paused, setPaused] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [question, setQuestion] = useState('');
  const [finished, setFinished] = useState(() => new Set(Object.entries(session.state.topics ?? {}).filter(([, value]) => value.done).map(([id]) => id)));
  const [bottom, setBottom] = useState(150);

  /** Every new action raises this, and whatever was running notices and stops. */
  const turn = useRef(0);
  const stepsNow = useRef(steps);
  const cursorNow = useRef(cursor);
  const score = useRef(0);
  const saver = useRef<ReturnType<typeof setTimeout> | null>(null);
  const topicNow = useRef(topic);
  const inkedNow = useRef(inked);
  useEffect(() => { inkedNow.current = inked; }, [inked]);

  const setList = (next: Step[]) => {
    stepsNow.current = next;
    setSteps(next);
  };

  const store = useCallback((patch: Partial<TopicProgress>, now = false) => {
    if (preview) return;
    const id = topicNow.current.id;
    progress.current[id] = { ...(progress.current[id] ?? { beat: 0 }), ...patch };
    if (saver.current) clearTimeout(saver.current);
    const save = () => void saveBoard(session.id, { current: topicNow.current.id, topics: progress.current } satisfies SessionState);
    if (now) save();
    else saver.current = setTimeout(save, 1200);
  }, [preview, session.id]);

  useEffect(() => {
    const leave = () => {
      if (!saver.current) return;
      clearTimeout(saver.current);
      saver.current = null;
      void saveBoard(session.id, { current: topicNow.current.id, topics: progress.current });
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [session.id]);

  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setBottom(Math.min(el.offsetHeight, window.innerHeight * 0.45)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  /** Speaks one line and writes its board item in step with the voice. */
  const perform = useCallback(async (step: Pick<Step, 'say' | 'mood' | 'url'> & Partial<Step>, mine: number) => {
    setLine({ text: step.say.replace(/\*\*/g, ''), mood: step.mood });
    setHeard(0);
    setPaused(false);
    const ringOn = step.point ? stepsNow.current.find((item) => item.lesson && item.at === step.point!.beat && item.show) : undefined;
    if (step.key && (step.show || ringOn)) board.current?.focus(step.show ? step.key : ringOn!.key);
    let last = 0;
    const done = await voice.speak(
      { url: step.url, text: step.say },
      (at) => {
        // The pen finishes a little before the voice, the way a real teacher's does.
        if (step.show && step.key) board.current?.write(step.key, at / 0.9);
        if (ringOn) board.current?.write(`${step.key}-ring`, (at - 0.12) / 0.25);
        if (at - last > 0.02 || at === 1) {
          last = at;
          setHeard(at);
        }
      },
      (loading) => mine === turn.current && setWaiting(loading),
    );
    if (mine !== turn.current) return false;
    setWaiting(false);
    board.current?.lift();
    if (step.key) setInked((before) => new Set([...before, step.key!, `${step.key}-ring`]));
    return done;
  }, [voice]);

  const sayFixed = useCallback((name: keyof typeof FIXED_LINES, mood: string, mine: number) =>
    perform({ say: FIXED_LINES[name], mood, url: voiceUrl({ say: name, topic: topicNow.current.id, ...(preview ? { preview: '1' } : {}) }, FIXED_LINES[name], topicNow.current.voice) }, mine), [perform, preview]);

  const readQuestion = useCallback(async (n: number, mine: number) => {
    const item = topicNow.current.lesson.quiz[n];
    const pick = (ref: string, text: string) => voiceUrl({ topic: topicNow.current.id, ref, ...(preview ? { preview: '1' } : {}) }, text, topicNow.current.voice);
    void voice.load(pick(`q${n}r`, item.right));
    void voice.load(pick(`q${n}w`, item.wrong.say));
    await perform({ say: item.q, mood: 'smirk', url: pick(`q${n}`, item.q) }, mine);
  }, [perform, preview, voice]);

  const startQuiz = useCallback(async () => {
    const mine = ++turn.current;
    voice.stop();
    score.current = 0;
    setPhase({ name: 'quiz', n: 0, wrong: [] });
    if (await sayFixed('quiz', 'smirk', mine)) await readQuestion(0, mine);
  }, [readQuestion, sayFixed, voice]);

  /** Plays from a step to the end of the lesson, or to the end of a doubt's answer. */
  const play = useCallback(async (from: number, until?: number) => {
    const mine = ++turn.current;
    voice.stop();
    setPhase({ name: 'lesson' });
    for (let i = from; i < (until ?? stepsNow.current.length); i++) {
      const step = stepsNow.current[i];
      // A doubt that was already answered is not explained again when the lesson moves on.
      if (i > from && !until && step.tone === 'doubt' && inkedNow.current.has(step.key)) continue;
      cursorNow.current = i;
      setCursor(i);
      setShown((before) => Math.max(before, i + 1));
      for (const ahead of stepsNow.current.slice(i + 1, i + 3)) void voice.load(ahead.url);
      if (!(await perform(step, mine))) return;
      if (step.lesson) store({ beat: step.at + 1 });
      await new Promise((resolve) => setTimeout(resolve, 260));
      if (mine !== turn.current) return;
    }
    if (until) {
      setPhase({ name: 'answered' });
      return;
    }
    void startQuiz();
  }, [perform, startQuiz, store, voice]);

  const openTopic = useCallback((at: number, fresh = false) => {
    const next = session.topics[at];
    if (next.locked) return;
    turn.current += 1;
    voice.stop();
    topicNow.current = next;
    if (fresh || progress.current[next.id]?.done) progress.current[next.id] = { ...progress.current[next.id], beat: 0 };
    const state = openAt(next, progress.current[next.id]?.beat ?? 0, fresh ? [] : (answers.current[next.id] ?? []), preview);
    setIndex(at);
    setList(state.steps);
    setShown(state.reached);
    setInked(state.inked);
    setDrawer(false);
    store({}, true);
    // Wait one frame so the new board is on the page before the pen starts.
    requestAnimationFrame(() => void play(state.reached));
  }, [play, preview, session.topics, store, voice]);

  const begin = () => {
    voice.unlock();
    if (cursorNow.current >= stepsNow.current.length) void startQuiz();
    else void play(cursorNow.current);
  };

  // A new board starts on the Continue tap that opened it.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || resumed) return;
    started.current = true;
    const frame = requestAnimationFrame(() => void play(0));
    return () => {
      cancelAnimationFrame(frame);
      started.current = false;
    };
  }, [play, resumed]);

  const goOn = async () => {
    const mine = ++turn.current;
    voice.stop();
    const here = stepsNow.current[cursorNow.current];
    // A line that was cut off by the doubt is said again from its start.
    const next = stepsNow.current.findIndex((step) => step.lesson && !inkedNow.current.has(step.key) && step.at >= (here?.at ?? 0));
    if (await sayFixed('back', 'happy', mine)) void (next < 0 ? startQuiz() : play(next));
  };

  const ask = async (quick?: (typeof CHIPS)[number][0]) => {
    const text = question.trim();
    if (preview || (!quick && text.length < 2)) return;
    voice.unlock();
    voice.stop();
    const mine = ++turn.current;
    const here = stepsNow.current[Math.min(cursorNow.current, stepsNow.current.length - 1)];
    const after = here.at;
    // Never leave a half-written word on the board while Lockie answers.
    board.current?.write(here.key, 1);
    board.current?.lift();
    setQuestion('');
    setDrawer(false);
    setPhase({ name: 'thinking' });
    const filler = sayFixed((['think0', 'think1', 'think2'] as const)[(text.length + after) % 3], 'thinking', mine);
    try {
      const reply = await askDoubt({ topicId: topicNow.current.id, after, ...(quick ? { quick } : { question: text }) });
      if (mine !== turn.current) return;
      const doubt: TutorDoubt = { id: reply.id, after, question: quick ? CHIPS.find(([id]) => id === quick)![1] : text, beats: reply.beats };
      const added = doubtSteps(doubt);
      void voice.load(added[0].url);
      const list = stepsNow.current.filter((step) => !added.some((item) => item.key === step.key));
      const at = list.findLastIndex((step) => step.at <= after) + 1;
      list.splice(at, 0, ...added);
      setList(list);
      if (reply.id) {
        const id = topicNow.current.id;
        answers.current[id] = [...(answers.current[id] ?? []).filter((item) => item.id !== reply.id), doubt];
        store({ doubts: [...(progress.current[id]?.doubts ?? []).filter((item) => item.id !== reply.id), { id: reply.id, after, q: doubt.question }] });
      }
      await filler;
      if (mine === turn.current) void play(at, at + added.length);
    } catch (error) {
      await filler;
      if (mine !== turn.current) return;
      const message = error instanceof Error ? error.message : 'That did not work. Please try again.';
      setLine({ text: message, mood: 'concerned' });
      setHeard(1);
      setPhase({ name: 'answered', error: message });
    }
  };

  const answer = async (choice: number) => {
    if (phase.name !== 'quiz' || phase.busy) return;
    const { n } = phase;
    const item = topic.lesson.quiz[n];
    const mine = ++turn.current;
    voice.stop();
    const url = (ref: string, text: string) => voiceUrl({ topic: topic.id, ref, ...(preview ? { preview: '1' } : {}) }, text, topic.voice);
    if (choice === item.answer) {
      if (!phase.wrong.length) score.current += 1;
      setPhase({ ...phase, right: true, busy: true });
      void chime(false);
      if (!(await perform({ say: item.right, mood: 'thumbsup', url: url(`q${n}r`, item.right) }, mine))) return;
      if (n + 1 < topic.lesson.quiz.length) {
        setPhase({ name: 'quiz', n: n + 1, wrong: [] });
        await readQuestion(n + 1, mine);
        return;
      }
      const total = topic.lesson.quiz.length;
      const right = score.current;
      store({ done: true, right, total, beat: topic.lesson.beats.length }, true);
      const all = new Set([...finished, topic.id]);
      setFinished(all);
      setPhase({ name: 'done', right, total });
      const chapterOver = session.topics.every((item2) => item2.chapterId !== topic.chapterId || all.has(item2.id));
      void chime(true);
      await sayFixed(chapterOver ? 'chapter' : right === total ? 'perfect' : 'passed', 'hyped', mine);
      return;
    }
    // Wrong: put the quiz away, explain it another way on the board, then ask the same thing again.
    const wrong = [...phase.wrong, choice];
    setPhase({ ...phase, wrong, busy: true });
    const again: Step = {
      key: `again-${n}-${wrong.length}-${mine}`, say: item.wrong.say, mood: 'concerned', url: url(`q${n}w`, item.wrong.say), at: topic.lesson.beats.length,
      show: item.wrong.show ?? { t: 'note', text: item.wrong.say }, picture: pictureUrl(item.wrong.show, topic.id, `q${n}`, preview),
      tone: 'again', label: 'One more time',
    };
    const list = [...stepsNow.current, again];
    setList(list);
    setShown(list.length);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (!(await perform(again, mine))) return;
    setPhase({ name: 'quiz', n, wrong });
    if (await sayFixed('retry', 'happy', mine)) await readQuestion(n, mine);
  };

  const toggle = useCallback(() => {
    setPaused((before) => {
      if (before) voice.resume();
      else voice.pause();
      return !before;
    });
  }, [voice]);

  const replay = () => {
    if (phase.name === 'quiz') void readQuestion(phase.n, ++turn.current);
    else void play(Math.min(cursorNow.current, stepsNow.current.length - 1));
  };
  const skip = () => {
    const step = stepsNow.current[cursorNow.current];
    if (step) {
      board.current?.write(step.key, 1);
      board.current?.write(`${step.key}-ring`, 1);
      setInked((before) => new Set([...before, step.key, `${step.key}-ring`]));
      if (step.lesson) store({ beat: step.at + 1 });
    }
    if (cursorNow.current + 1 >= stepsNow.current.length) void startQuiz();
    else void play(cursorNow.current + 1);
  };

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest('input,textarea,button,a')) return;
      if (event.code === 'Space' && phase.name === 'lesson') {
        event.preventDefault();
        toggle();
      }
      if (event.key === 'Escape') setDrawer(false);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [phase.name, toggle]);

  const blocks = useMemo<Block[]>(() => {
    const visible = steps.slice(0, shown);
    return visible.flatMap((step) =>
      step.show
        ? [{
            key: step.key, show: step.show, picture: step.picture, tone: step.tone, label: step.label,
            rings: step.lesson
              ? visible.filter((item) => item.lesson && item.point?.beat === step.at).map((item) => ({ key: `${item.key}-ring`, style: item.point!.style }))
              : undefined,
          }]
        : [],
    );
  }, [steps, shown]);

  const next = session.topics.findIndex((item, i) => i > index && !finished.has(item.id));
  const nextLocked = next >= 0 && Boolean(session.topics[next].locked);
  const quiz = phase.name === 'quiz' ? topic.lesson.quiz[phase.n] : null;
  const cut = Math.round(line.text.length * heard);
  const edge = heard >= 1 ? line.text.length : line.text.lastIndexOf(' ', cut);
  const teaching = phase.name === 'lesson' || phase.name === 'answered' || phase.name === 'thinking';

  return (
    <div className={styles.stage}>
      <Board ref={board} blocks={blocks} inked={inked} bottom={bottom} />

      <header className={styles.top}>
        <button type="button" className={styles.icon} onClick={onExit} aria-label={preview ? 'Close preview' : 'Leave this board'}><LogOut size={18} aria-hidden="true" /></button>
        <button type="button" className={styles.where} onClick={() => setDrawer(true)} aria-haspopup="dialog">
          <ListTree size={17} aria-hidden="true" />
          <span><b>{topic.title}</b><small>Topic {index + 1} of {session.topics.length}</small></span>
        </button>
        <ThemeToggle compact />
      </header>
      <div className={styles.progress} aria-hidden="true">
        {session.topics.map((item, i) => <i key={item.id} data-on={finished.has(item.id) || undefined} data-now={i === index || undefined} />)}
      </div>

      <div className={styles.dock} ref={dock}>
        <div className={styles.speech}>
          <Image src={`/lockie/lockie-${waiting && phase.name !== 'quiz' ? 'thinking' : line.mood}.webp`} alt="" width={76} height={76} className={`${styles.lockie} ${heard > 0 && heard < 1 && !paused ? styles.talk : ''}`} unoptimized priority />
          <p aria-live="polite" className={styles.caption}>
            {line.text ? <><span>{line.text.slice(0, Math.max(0, edge))}</span><em>{line.text.slice(Math.max(0, edge))}</em></> : <em>Lockie is getting the marker ready…</em>}
          </p>
        </div>

        {phase.name === 'start' && resumed && (
          <div className={styles.row}>
            <button type="button" className={styles.primary} onClick={begin} data-testid="tutor-resume"><CirclePlay size={18} aria-hidden="true" /> Welcome back. Continue</button>
            <button type="button" className={styles.chip} onClick={() => { voice.unlock(); openTopic(index, true); }}>Start this topic again</button>
          </div>
        )}

        {quiz && phase.name === 'quiz' && (
          <div className={styles.quiz} role="group" aria-label="Quick quiz" data-busy={(phase.busy && !phase.right) || undefined}>
            <p className={styles.count}>Question {phase.n + 1} of {topic.lesson.quiz.length}</p>
            <h2>{quiz.q}</h2>
            <div className={styles.options}>
              {quiz.options.map((option, i) => {
                const right = phase.right && i === quiz.answer;
                const wrong = phase.wrong.includes(i);
                return (
                  <button key={i} type="button" disabled={phase.busy || wrong} data-right={right || undefined} data-wrong={wrong || undefined} onClick={() => void answer(i)}>
                    <b>{right ? <Check size={16} aria-label="Right" /> : wrong ? <X size={16} aria-label="Wrong" /> : 'ABCD'[i]}</b>{option}
                  </button>
                );
              })}
            </div>
            {phase.right && <p className={styles.praise}>{PRAISE[phase.n % PRAISE.length]}</p>}
          </div>
        )}

        {phase.name === 'done' && (
          <div className={styles.doneCard}>
            <h2>{next < 0 && finished.size >= session.topics.length ? 'Board cleared. You actually did it! 🎉' : 'Topic done! 🎉'}</h2>
            <p>{phase.right} of {phase.total} right on the first try.</p>
            {nextLocked && <p>That was your free lesson. Next up is <b>{session.topics[next].title}</b>. Premium opens it, and every other topic and chapter too.</p>}
            <div className={styles.row}>
              {nextLocked && <Link href="/premium" className={styles.primary} data-testid="tutor-premium"><Lock size={16} aria-hidden="true" /> Unlock the rest</Link>}
              {next >= 0 && !nextLocked && (
                <button type="button" className={styles.primary} onClick={() => { voice.unlock(); openTopic(next); }} data-testid="tutor-next">
                  Next: {session.topics[next].title} <ChevronRight size={18} aria-hidden="true" />
                </button>
              )}
              <button type="button" className={next < 0 ? styles.primary : styles.chip} onClick={() => { voice.unlock(); openTopic(index, true); }}>Do this one again</button>
              {next < 0 && <button type="button" className={styles.chip} onClick={onExit}>Pick another chapter</button>}
            </div>
          </div>
        )}

        {teaching && (
          <>
            <div className={styles.row}>
              {phase.name === 'answered' && (
                <button type="button" className={styles.primary} onClick={() => { voice.unlock(); void goOn(); }} data-testid="tutor-continue">{phase.error ? 'Back to the lesson' : 'Got it, continue'}</button>
              )}
              {!preview && CHIPS.map(([id, label]) => <button key={id} type="button" className={styles.chip} disabled={phase.name === 'thinking'} onClick={() => void ask(id)}>{label}</button>)}
              <button type="button" className={styles.chip} disabled={phase.name === 'thinking'} onClick={() => { voice.unlock(); void startQuiz(); }}>Quiz me</button>
            </div>
            <div className={styles.controls}>
              {phase.name === 'lesson' && (
                <>
                  <button type="button" className={styles.icon} onClick={toggle} aria-label={paused ? 'Play' : 'Pause'} data-testid="tutor-pause">
                    {waiting ? <LoaderCircle size={20} className={styles.spin} aria-hidden="true" /> : paused ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}
                  </button>
                  <button type="button" className={styles.icon} onClick={replay} aria-label="Say that again"><RotateCcw size={18} aria-hidden="true" /></button>
                  <button type="button" className={styles.icon} onClick={skip} aria-label="Skip to the next point" data-testid="tutor-skip"><SkipForward size={18} aria-hidden="true" /></button>
                </>
              )}
              {!preview && (
                <form className={styles.ask} onSubmit={(event) => { event.preventDefault(); void ask(); }}>
                  <input
                    value={question}
                    maxLength={500}
                    onChange={(event) => setQuestion(event.target.value)}
                    onFocus={() => { if (phase.name === 'lesson' && !paused) toggle(); }}
                    placeholder="Got a doubt? Type it, no judgement"
                    aria-label="Type your doubt"
                    disabled={phase.name === 'thinking'}
                  />
                  <button type="submit" aria-label="Ask Lockie" disabled={phase.name === 'thinking' || question.trim().length < 2}>
                    {phase.name === 'thinking' ? <LoaderCircle size={18} className={styles.spin} aria-hidden="true" /> : <ArrowUp size={18} aria-hidden="true" />}
                  </button>
                </form>
              )}
              <button type="button" className={`${styles.icon} ${styles.speed}`} onClick={() => { const n = (speed + 1) % SPEEDS.length; setSpeed(n); voice.setRate(SPEEDS[n]); }} aria-label={`Speed ${SPEEDS[speed]} times. Tap to change`}>{SPEEDS[speed]}×</button>
              <button type="button" className={styles.icon} onClick={() => { setMuted(!muted); voice.setMuted(!muted); }} aria-label={muted ? 'Turn the voice on' : 'Mute the voice'} aria-pressed={muted}>{muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}</button>
            </div>
          </>
        )}
      </div>

      {drawer && (
        <div className={styles.shade} onClick={() => setDrawer(false)}>
          <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="Topics on this board" onClick={(event) => event.stopPropagation()}>
            <header><h2>Topics</h2><button type="button" className={styles.icon} onClick={() => setDrawer(false)} aria-label="Close" autoFocus><X size={18} aria-hidden="true" /></button></header>
            <ol>
              {session.topics.map((item, i) => (
                <li key={item.id}>
                  {(i === 0 || session.topics[i - 1].chapterId !== item.chapterId) && <p>{item.chapter}</p>}
                  {item.locked ? (
                    <Link href="/premium"><b><Lock size={13} aria-label="Premium" /></b>{item.title}</Link>
                  ) : (
                    <button type="button" aria-current={i === index || undefined} onClick={() => { voice.unlock(); openTopic(i); }}>
                      <b>{finished.has(item.id) ? <Check size={15} aria-label="Done" /> : i + 1}</b>{item.title}
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </aside>
        </div>
      )}
    </div>
  );
}
