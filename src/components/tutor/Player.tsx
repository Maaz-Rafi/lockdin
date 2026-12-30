'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Check, ChevronRight, CirclePlay, ListTree, LoaderCircle, Lock, LogOut, Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX, X,
} from 'lucide-react';
import { MAX_DOUBT } from '@/lib/tutor/doubt-text.mjs';
import { FIXED_LINES, MAX_WRITTEN, questionAt } from '@/lib/tutor/lesson.mjs';
import type { Marking } from '@/lib/guide/answer-marking.mjs';
import { TUTOR_CHAPTER_XP, TUTOR_TOPIC_XP } from '@/lib/xp/pot.mjs';
import type { Beat, Earned, Question, SessionState, Show, TopicProgress, TutorDoubt, TutorSession, TutorTopic } from '@/lib/tutor/types';
import { ThemeToggle } from '@/components/theme/ThemeProvider';
import { askDoubt, markAnswer, pictureUrl, saveBoard, voiceUrl } from './api';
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
  words?: string;
  /** The lesson line this step is, or comes after. */
  at: number;
  lesson?: boolean;
};
type Phase =
  | { name: 'start' }
  | { name: 'lesson' }
  | { name: 'thinking' }
  | { name: 'answered'; error?: string }
  /** w: guess before the lesson. c: quick check inside it, after line n. q: the quiz at the end. */
  | { name: 'quiz'; kind: Kind; n: number; wrong: number[]; right?: boolean; busy?: boolean }
  | { name: 'write'; busy?: boolean; marking?: Marking; help?: boolean; error?: string }
  | { name: 'done'; right: number; total: number; marks?: number; outOf?: number };
type Kind = 'w' | 'c' | 'q';

const SPEEDS = [1, 1.25, 1.5, 0.8];
const CHIPS = [
  ['simpler', 'Explain simpler'],
  ['example', 'Real example'],
  ['exam', 'What to write in exam'],
] as const;
const points = (n: number) => String(Math.round(n * 10) / 10);
const PRAISE = ['Correct!', 'Ate that.', 'Too easy for you.', 'Exactly.'];

const lessonSteps = (topic: TutorTopic, preview: boolean): Step[] =>
  topic.lesson.beats.map((beat, i) => ({
    key: `b${i}`, say: beat.say, mood: beat.mood, show: beat.show, point: beat.point, at: i, lesson: true,
    url: voiceUrl({ topic: topic.id, ref: `b${i}`, ...(preview ? { preview: '1' } : {}) }, beat.say, topic.voice),
    picture: pictureUrl(beat.show, topic.id, `b${i}`, preview),
  }));

const doubtSteps = (doubt: TutorDoubt): Step[] =>
  doubt.beats.map((beat, i) => ({
    key: `d-${doubt.id || 'now'}-${i}-${doubt.after}`, say: beat.say, mood: beat.mood, at: doubt.after, tone: 'doubt',
    show: beat.show ?? { t: 'note', text: beat.say },
    // The whole explanation stays readable on the board, not only its key words.
    words: beat.show ? beat.say : undefined,
    label: i === 0 ? `You asked: ${doubt.question.length > 160 ? `${doubt.question.slice(0, 157)}…` : doubt.question}` : undefined,
    url: doubt.id ? voiceUrl({ doubt: doubt.id, ref: `d${i}` }, beat.say) : null,
  }));
/** An answer that is still being written: `end` is the step after its last line so far. */
type Growing = { end: number; more: (from: number) => Promise<boolean> };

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
  const caption = useRef<HTMLParagraphElement>(null);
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
  const [essay, setEssay] = useState('');
  const [finished, setFinished] = useState(() => new Set(Object.entries(session.state.topics ?? {}).filter(([, value]) => value.done).map(([id]) => id)));
  /** Topics that paid XP and chapters that got ticked off while this board was open. */
  const [earned, setEarned] = useState<Omit<Earned, 'xp'>>({ topics: [], chapters: [], bonus: [] });
  const [bottom, setBottom] = useState(150);

  /** Every new action raises this, and whatever was running notices and stops. */
  const turn = useRef(0);
  const stepsNow = useRef(steps);
  const cursorNow = useRef(cursor);
  const score = useRef(0);
  /** Topics whose guesses are over, and lines whose check was answered, so neither is asked twice. */
  const warmed = useRef(new Set(Object.entries(session.state.topics ?? {}).filter(([, value]) => value.warm).map(([id]) => id)));
  const checked = useRef(new Set<string>());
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
    const save = async () => {
      const got = await saveBoard(session.id, { current: topicNow.current.id, topics: progress.current } satisfies SessionState);
      if (got && (got.xp || got.chapters.length)) setEarned((before) => ({ topics: [...before.topics, ...got.topics], chapters: [...before.chapters, ...got.chapters], bonus: [...before.bonus, ...got.bonus] }));
    };
    if (now) void save();
    else saver.current = setTimeout(() => void save(), 1200);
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

  const lineUrl = useCallback((ref: string, text: string) =>
    voiceUrl({ topic: topicNow.current.id, ref, ...(preview ? { preview: '1' } : {}) }, text, topicNow.current.voice), [preview]);

  const readQuestion = useCallback(async (kind: Kind, n: number, mine: number) => {
    const ref = `${kind}${n}`;
    const item = questionAt(topicNow.current.lesson, ref) as Question | null;
    if (!item) return;
    void voice.load(lineUrl(`${ref}r`, item.right));
    void voice.load(lineUrl(`${ref}w`, item.wrong.say));
    await perform({ say: item.q, mood: 'smirk', url: lineUrl(ref, item.q) }, mine);
  }, [lineUrl, perform, voice]);

  const startQuiz = useCallback(async () => {
    const mine = ++turn.current;
    voice.stop();
    score.current = 0;
    setPhase({ name: 'quiz', kind: 'q', n: 0, wrong: [] });
    if (await sayFixed('quiz', 'smirk', mine)) await readQuestion('q', 0, mine);
  }, [readQuestion, sayFixed, voice]);

  /** Plays from a step to the end of the lesson, or to the end of a doubt's answer, also while it is being written. */
  const play = useCallback(async (from: number, until?: Growing) => {
    const mine = ++turn.current;
    voice.stop();
    setPhase({ name: 'lesson' });
    for (let i = from; ; i++) {
      if (until && i >= until.end) {
        setWaiting(true);
        const more = await until.more(i);
        if (mine !== turn.current) return;
        setWaiting(false);
        if (!more) break;
      } else if (i >= stepsNow.current.length) break;
      const step = stepsNow.current[i];
      // A doubt that was already answered is not explained again when the lesson moves on.
      if (i > from && !until && step.tone && inkedNow.current.has(step.key)) continue;
      cursorNow.current = i;
      setCursor(i);
      setShown((before) => Math.max(before, i + 1));
      for (const ahead of stepsNow.current.slice(i + 1, i + 3)) void voice.load(ahead.url);
      if (!(await perform(step, mine))) return;
      if (step.lesson) store({ beat: step.at + 1 });
      await new Promise((resolve) => setTimeout(resolve, 260));
      if (mine !== turn.current) return;
      // A quick question about what was just taught. The lesson goes on once it is answered.
      const spot = `${topicNow.current.id}:${step.at}`;
      if (step.lesson && !until && topicNow.current.lesson.beats[step.at]?.check && !checked.current.has(spot)) {
        checked.current.add(spot);
        setPhase({ name: 'quiz', kind: 'c', n: step.at, wrong: [] });
        if (await sayFixed('check', 'thinking', mine)) await readQuestion('c', step.at, mine);
        return;
      }
    }
    if (until) {
      setPhase({ name: 'answered' });
      return;
    }
    void startQuiz();
  }, [perform, readQuestion, sayFixed, startQuiz, store, voice]);

  const guessed = useCallback(() => {
    warmed.current.add(topicNow.current.id);
    store({ warm: true });
  }, [store]);

  /** Starts or continues a topic. A fresh one opens with a guess, because a guess makes the answer stick. */
  const enter = useCallback(async (from: number) => {
    if (from > 0 || !topicNow.current.lesson.warm?.length || warmed.current.has(topicNow.current.id)) return play(from);
    const mine = ++turn.current;
    voice.stop();
    setPhase({ name: 'quiz', kind: 'w', n: 0, wrong: [] });
    if (await sayFixed('warm', 'smirk', mine)) await readQuestion('w', 0, mine);
  }, [play, readQuestion, sayFixed, voice]);

  const openTopic = useCallback((at: number, fresh = false) => {
    const next = session.topics[at];
    if (next.locked) return;
    turn.current += 1;
    voice.stop();
    topicNow.current = next;
    setEssay('');
    if (fresh || progress.current[next.id]?.done) {
      progress.current[next.id] = { ...progress.current[next.id], beat: 0 };
      for (const spot of [...checked.current]) if (spot.startsWith(next.id)) checked.current.delete(spot);
    }
    const state = openAt(next, progress.current[next.id]?.beat ?? 0, fresh ? [] : (answers.current[next.id] ?? []), preview);
    setIndex(at);
    setList(state.steps);
    setShown(state.reached);
    setInked(state.inked);
    setDrawer(false);
    store({}, true);
    // Wait one frame so the new board is on the page before the pen starts.
    requestAnimationFrame(() => void enter(state.reached));
  }, [enter, preview, session.topics, store, voice]);

  const begin = () => {
    voice.unlock();
    if (cursorNow.current >= stepsNow.current.length) void startQuiz();
    else void enter(cursorNow.current);
  };

  // A new board starts on the Continue tap that opened it.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || resumed) return;
    started.current = true;
    const frame = requestAnimationFrame(() => void enter(0));
    return () => {
      cancelAnimationFrame(frame);
      started.current = false;
    };
  }, [enter, resumed]);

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
    setLine({ text: 'Thinking…', mood: 'thinking' });
    setHeard(1);
    // An answer that is there at once needs no "let me think".
    let filler: Promise<unknown> | null = null;
    const thinking = setTimeout(() => {
      if (mine === turn.current) filler = sayFixed((['think0', 'think1', 'think2'] as const)[(text.length + after) % 3], 'thinking', mine);
    }, 500);

    const id = topicNow.current.id;
    const doubt: TutorDoubt = { id: '', after, question: quick ? CHIPS.find(([key]) => key === quick)![1] : text, beats: [] };
    let writing = true;
    let wake = () => {};
    const growing: Growing = {
      end: 0,
      async more(from) {
        while (from >= growing.end && writing) await new Promise<void>((resolve) => { wake = resolve; });
        return from < growing.end;
      },
    };
    let at = -1;
    try {
      const { again } = await askDoubt(
        { topicId: id, after, ...(quick ? { quick } : { question: text }) },
        ({ id: saved, beat }) => {
          doubt.id = saved;
          doubt.beats = [...doubt.beats, beat];
          if (topicNow.current.id !== id) return;
          const added = doubtSteps(doubt);
          const step = added[added.length - 1];
          void voice.load(step.url);
          // The same doubt asked twice stays on the board once.
          const list = at < 0 ? stepsNow.current.filter((item) => !item.tone || !item.key.startsWith(`d-${saved || 'now'}-`) || item.at !== after) : [...stepsNow.current];
          if (at < 0) {
            at = list.findLastIndex((item) => item.at <= after) + 1;
            cursorNow.current = Math.min(cursorNow.current, at - 1);
          }
          const spot = at + added.length - 1;
          // They already went on with the lesson: the rest waits for the next time this board is opened.
          if (added.length > 1 && cursorNow.current >= spot) return;
          list.splice(spot, 0, step);
          setList(list);
          growing.end = spot + 1;
          wake();
          if (added.length > 1) return;
          clearTimeout(thinking);
          void (async () => {
            await filler;
            if (mine === turn.current) void play(at, growing);
          })();
        },
        () => { if (mine === turn.current) setLine({ text: 'This one needs a fact check. Looking it up…', mood: 'thinking' }); },
      );
      if (doubt.id) {
        answers.current[id] = [...(answers.current[id] ?? []).filter((item) => item.id !== doubt.id), doubt];
        const kept = [...(progress.current[id]?.doubts ?? []).filter((item) => item.id !== doubt.id), { id: doubt.id, after, q: doubt.question.slice(0, 600) }];
        if (topicNow.current.id === id) store({ doubts: kept });
        else if (progress.current[id]) progress.current[id].doubts = kept;
      }
      if (again && !quick) setQuestion((typed) => typed || text);
    } catch (error) {
      clearTimeout(thinking);
      await filler;
      // What they typed is never lost.
      if (!quick) setQuestion((typed) => typed || text);
      if (mine !== turn.current) return;
      const message = error instanceof Error ? error.message : 'That did not work. Please try again.';
      setLine({ text: message, mood: 'concerned' });
      setHeard(1);
      setPhase({ name: 'answered', error: message });
    } finally {
      clearTimeout(thinking);
      writing = false;
      wake();
    }
  };

  const finish = async (marks?: { marks: number; outOf: number }) => {
    const mine = ++turn.current;
    voice.stop();
    const total = topic.lesson.quiz.length;
    const right = score.current;
    const all = new Set([...finished, topic.id]);
    setPhase({ name: 'done', right, total, ...marks });
    if (marks) store(marks, true);
    void chime(true);
    const chapterOver = session.topics.every((item) => item.chapterId !== topic.chapterId || all.has(item.id));
    await sayFixed(chapterOver ? 'chapter' : right === total ? 'perfect' : 'passed', 'hyped', mine);
  };

  /** After a right answer, or a skipped question: the next one, or back to where the lesson was. */
  const after = async (kind: Kind, n: number, mine: number) => {
    if (kind === 'w') {
      if (topic.lesson.warm?.[n + 1]) {
        setPhase({ name: 'quiz', kind, n: n + 1, wrong: [] });
        await readQuestion(kind, n + 1, mine);
        return;
      }
      guessed();
      if (await sayFixed('start', 'happy', mine)) void play(0);
      return;
    }
    if (kind === 'c') {
      if (cursorNow.current + 1 >= stepsNow.current.length) void startQuiz();
      else void play(cursorNow.current + 1);
      return;
    }
    if (n + 1 < topic.lesson.quiz.length) {
      setPhase({ name: 'quiz', kind, n: n + 1, wrong: [] });
      await readQuestion(kind, n + 1, mine);
      return;
    }
    // The topic counts as done here, also when the student leaves before writing the last answer.
    store({ done: true, right: score.current, total: topic.lesson.quiz.length, beat: topic.lesson.beats.length }, true);
    setFinished((before) => new Set([...before, topic.id]));
    const open = topic.lesson.write?.[0];
    if (!open) {
      await finish();
      return;
    }
    setPhase({ name: 'write' });
    if (await sayFixed('write', 'smirk', mine)) await perform({ say: open.q, mood: 'pointing', url: lineUrl('s0', open.q) }, mine);
  };

  /** Writes something extra on the board right after the line we are at, and reads it out. */
  const addStep = async (step: Step, at: number, mine: number) => {
    const list = [...stepsNow.current];
    list.splice(at, 0, step);
    setList(list);
    setShown((before) => Math.max(before + 1, at + 1));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return perform(step, mine);
  };

  const answer = async (choice: number) => {
    if (phase.name !== 'quiz' || phase.busy) return;
    const { n, kind } = phase;
    const ref = `${kind}${n}`;
    const item = questionAt(topic.lesson, ref) as Question | null;
    if (!item) return;
    const mine = ++turn.current;
    voice.unlock();
    voice.stop();
    if (choice === item.answer) {
      if (kind === 'q' && !phase.wrong.length) score.current += 1;
      setPhase({ ...phase, right: true, busy: true });
      if (kind !== 'w') void chime(false);
      if (await perform({ say: item.right, mood: 'thumbsup', url: lineUrl(`${ref}r`, item.right) }, mine)) await after(kind, n, mine);
      return;
    }
    const wrong = [...phase.wrong, choice];
    if (kind === 'w') {
      // A guess is allowed to be wrong: show the answer and move on.
      setPhase({ ...phase, wrong, right: true, busy: true });
      if (await perform({ say: item.wrong.say, mood: 'smirk', url: lineUrl(`${ref}w`, item.wrong.say) }, mine)) await after(kind, n, mine);
      return;
    }
    // Wrong: put the question away, explain it another way on the board, then ask the same thing again.
    setPhase({ ...phase, wrong, busy: true });
    const at = kind === 'c' ? cursorNow.current + 1 : stepsNow.current.length;
    const again: Step = {
      key: `again-${ref}-${wrong.length}-${mine}`, say: item.wrong.say, mood: 'concerned', url: lineUrl(`${ref}w`, item.wrong.say),
      at: kind === 'c' ? n : topic.lesson.beats.length,
      show: item.wrong.show ?? { t: 'note', text: item.wrong.say }, picture: pictureUrl(item.wrong.show, topic.id, ref, preview),
      tone: 'again', label: 'One more time',
    };
    if (!(await addStep(again, at, mine))) return;
    if (kind === 'c') {
      cursorNow.current = at;
      setCursor(at);
    }
    setPhase({ name: 'quiz', kind, n, wrong });
    if (await sayFixed('retry', 'happy', mine)) await readQuestion(kind, n, mine);
  };

  const skipQuestion = () => {
    if (phase.name !== 'quiz') return;
    const mine = ++turn.current;
    voice.unlock();
    voice.stop();
    if (phase.kind === 'w') {
      guessed();
      void play(0);
    } else void after(phase.kind, phase.n, mine);
  };

  const handIn = async (text: string) => {
    if (phase.name !== 'write' || phase.busy) return;
    const mine = ++turn.current;
    voice.unlock();
    voice.stop();
    setPhase({ name: 'write', busy: true });
    const reading = sayFixed('marking', 'thinking', mine);
    try {
      const { marking, help } = await markAnswer({ topicId: topic.id, n: 0, answer: text, ...(preview ? { preview: true } : {}) });
      await reading;
      if (mine !== turn.current) return;
      const base = { key: `mark-${mine}`, at: topic.lesson.beats.length, tone: 'again' as const };
      if (help || !marking) {
        setPhase({ name: 'write', help: true });
        if (help) await addStep({ ...base, say: help.say, mood: help.mood, show: help.show, url: null }, stepsNow.current.length, mine);
        return;
      }
      const share = marking.outOf ? marking.marks / marking.outOf : 0;
      const line = share >= 0.8 ? 'great' as const : share >= 0.4 ? 'almost' as const : 'learn' as const;
      const items = [...marking.gotRight.slice(0, 3).map((item) => `**Got it:** ${item}`), ...marking.missing.slice(0, 3).map((item) => `**Add:** ${item}`)];
      setPhase({ name: 'write', marking });
      store({ marks: marking.marks, outOf: marking.outOf });
      if (share >= 0.8) void chime(false);
      await addStep({
        ...base, say: FIXED_LINES[line], mood: share >= 0.8 ? 'hyped' : 'happy', label: 'Your written answer',
        url: voiceUrl({ say: line, topic: topic.id, ...(preview ? { preview: '1' } : {}) }, FIXED_LINES[line], topic.voice),
        show: items.length ? { t: 'list', title: `${points(marking.marks)} out of ${marking.outOf}`, items } : { t: 'title', text: `${points(marking.marks)} out of ${marking.outOf}` },
      }, stepsNow.current.length, mine);
    } catch (error) {
      await reading;
      if (mine === turn.current) setPhase({ name: 'write', error: error instanceof Error ? error.message : 'That did not work. Please try again.' });
    }
  };

  const toggle = useCallback(() => {
    setPaused((before) => {
      if (before) voice.resume();
      else voice.pause();
      return !before;
    });
  }, [voice]);

  const replay = () => {
    if (phase.name === 'quiz') void readQuestion(phase.kind, phase.n, ++turn.current);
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
            key: step.key, show: step.show, picture: step.picture, tone: step.tone, label: step.label, words: step.words,
            rings: step.lesson
              ? visible.filter((item) => item.lesson && item.point?.beat === step.at).map((item) => ({ key: `${item.key}-ring`, style: item.point!.style }))
              : undefined,
          }]
        : [],
    );
  }, [steps, shown]);

  const next = session.topics.findIndex((item, i) => i > index && !finished.has(item.id));
  const nextLocked = next >= 0 && Boolean(session.topics[next].locked);
  const quiz = phase.name === 'quiz' ? (questionAt(topic.lesson, `${phase.kind}${phase.n}`) as Question | null) : null;
  const open = phase.name === 'write' ? topic.lesson.write?.[0] : null;
  const cut = Math.round(line.text.length * heard);
  const edge = heard >= 1 ? line.text.length : line.text.lastIndexOf(' ', cut);
  // On a phone a long line is taller than its box, so the box follows the voice.
  useEffect(() => {
    const box = caption.current;
    if (box) box.scrollTop = (box.scrollHeight - box.clientHeight) * Math.max(0, heard * 1.2 - 0.15);
  }, [heard, line.text]);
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
          <p ref={caption} aria-live="polite" className={styles.caption}>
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
            <p className={styles.count}>
              {phase.kind === 'w' ? `Just guess, no marks (${phase.n + 1} of ${topic.lesson.warm?.length ?? 1})` : phase.kind === 'c' ? 'Quick check' : `Question ${phase.n + 1} of ${topic.lesson.quiz.length}`}
            </p>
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
            {phase.right && !(phase.kind === 'w' && phase.wrong.length) && <p className={styles.praise}>{phase.kind === 'w' ? 'Good guess!' : PRAISE[phase.n % PRAISE.length]}</p>}
            {phase.kind !== 'q' && !phase.busy && (
              <div className={styles.row}><button type="button" className={styles.chip} onClick={skipQuestion} data-testid="tutor-skip-question">{phase.kind === 'w' ? 'Skip, just teach me' : 'Skip this question'}</button></div>
            )}
          </div>
        )}

        {open && phase.name === 'write' && (
          <div className={styles.quiz} role="group" aria-label="Written question">
            {!phase.marking && <p className={styles.count}>Write it yourself, {open.marks} marks</p>}
            <h2>{open.q}</h2>
            {phase.help ? (
              <div className={styles.row}><button type="button" className={styles.primary} onClick={() => void finish()}>Back to my board</button></div>
            ) : phase.marking ? (
              <>
                <div className={styles.result} data-testid="tutor-marks">
                  <p><span className={styles.marks}>{phase.marking.estimated ? 'About ' : ''}{points(phase.marking.marks)} / {phase.marking.outOf}</span> {phase.marking.verdict}</p>
                  {phase.marking.fixes.length > 0 && (
                    <ul>{phase.marking.fixes.map((fix, i) => <li key={i}>{fix.said && <>You wrote “{fix.said}”. </>}{fix.problem} {fix.better && <b>Write: {fix.better}</b>}</li>)}</ul>
                  )}
                  <details open={phase.marking.marks === 0 || undefined}><summary>The answer that gets full marks</summary><p>{phase.marking.idealAnswer}</p></details>
                  {phase.marking.examTip && <p><b>Exam tip:</b> {phase.marking.examTip}</p>}
                </div>
                <div className={styles.row}>
                  <button type="button" className={styles.primary} onClick={() => { voice.unlock(); void finish({ marks: phase.marking!.marks, outOf: phase.marking!.outOf }); }} data-testid="tutor-write-done">Continue <ChevronRight size={18} aria-hidden="true" /></button>
                  <button type="button" className={styles.chip} onClick={() => { turn.current += 1; voice.stop(); setPhase({ name: 'write' }); }}>Write it again</button>
                </div>
              </>
            ) : (
              <form onSubmit={(event) => { event.preventDefault(); if (essay.trim().length > 2) void handIn(essay); }} style={{ display: 'grid', gap: 10 }}>
                <textarea value={essay} maxLength={MAX_WRITTEN} rows={4} disabled={phase.busy} onChange={(event) => setEssay(event.target.value)} aria-label="Your answer" placeholder="Write it like you would in the exam. Spelling does not matter here." />
                {phase.error && <p role="alert" className={styles.error}>{phase.error}</p>}
                <div className={styles.row}>
                  <button type="submit" className={styles.primary} disabled={phase.busy || essay.trim().length < 3} data-testid="tutor-hand-in">
                    {phase.busy && <LoaderCircle size={18} className={styles.spin} aria-hidden="true" />} {phase.busy ? 'Lockie is reading…' : 'Check my answer'}
                  </button>
                  <button type="button" className={styles.chip} disabled={phase.busy} onClick={() => void handIn('no idea')}>No idea, show me</button>
                  <button type="button" className={styles.chip} disabled={phase.busy} onClick={() => { voice.unlock(); void finish(); }}>Skip</button>
                </div>
              </form>
            )}
          </div>
        )}

        {phase.name === 'done' && (
          <div className={styles.doneCard}>
            <h2>{next < 0 && finished.size >= session.topics.length ? 'Board cleared. You actually did it! 🎉' : 'Topic done! 🎉'}</h2>
            <p>{phase.right} of {phase.total} right on the first try{phase.outOf ? `, and ${points(phase.marks ?? 0)} of ${phase.outOf} marks for your written answer` : ''}.</p>
            <div role="status">
              {earned.topics.includes(topic.id) && <p className={styles.xp}>+{TUTOR_TOPIC_XP} XP</p>}
              {earned.bonus.includes(topic.chapterId) && <p className={styles.xp}>+{TUTOR_CHAPTER_XP} XP for the whole chapter</p>}
              {earned.chapters.includes(topic.chapterId) && <p><b>{topic.chapter}</b> is now marked complete across your whole LOCKD.IN.</p>}
            </div>
            {topic.lesson.sources?.length ? (
              <details className={styles.hint}><summary>Some of this came from the web</summary>{topic.lesson.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer nofollow" style={{ display: 'block' }}>{source.title}</a>)}</details>
            ) : null}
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
                  <textarea
                    value={question}
                    rows={1}
                    maxLength={MAX_DOUBT}
                    onChange={(event) => setQuestion(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                      event.preventDefault();
                      void ask();
                    }}
                    onFocus={() => { if (phase.name === 'lesson' && !paused) toggle(); }}
                    placeholder="Got a doubt? Type it, no judgement"
                    aria-label="Type your doubt"
                    enterKeyHint="send"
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
