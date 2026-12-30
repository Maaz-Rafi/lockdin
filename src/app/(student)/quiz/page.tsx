'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Bell, Loader2, Lock } from 'lucide-react';
import { KahootChoices } from '@/components/arena/KahootChoices';
import {
  Arena, Below, Face, LevelPicker, LockieSays, OpponentPicker, RoundDots, RoundPicker, Scoreboard, Stage, Stat, Trouble, Verdict, Versus,
  arena, useMe, useTopOn,
} from '@/components/arena/FightNight';
import { ReportIssue } from '@/components/experience/ReportIssue';
import { PageShell } from '@/components/layout/PageShell';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import { learningRequest, useLearningCatalog } from '@/components/learning/use-learning';
import { arenaLine } from '@/lib/arena-poster.mjs';
import { keep, peek } from '@/lib/client-cache';
import { DAILY_ANSWERS, QUIZ_XP } from '@/lib/xp/pot.mjs';
import { Difficulty } from '@/types';

type Selection = { subjectId: string; chapterId: string; difficulty: Difficulty; count: number; requestId: string };
type QuizAccess = { paid: boolean; freeUsed: boolean; saved: Selection | null; resume: Selection | null };
type ArenaQuestion = { question_text: string; options: string[]; difficulty: Difficulty };
type Feedback = { choice: number; correctAnswer: number; explanation: string; source: { title: string; page: number | null } };
type Completion = { score: number; total: number; xp: number; /** The daily limit for right answers cut it short. */ capped?: boolean };

export default function QuizArenaPage() {
  return <Suspense fallback={<Shimmer label="Loading Quiz Arena…" kind="cards" className="p-6" />}><QuizArena /></Suspense>;
}

function QuizArena() {
  const search = useSearchParams();
  const [inProgress, setInProgress] = useState(false);
  const { data: course, error: courseError } = useLearningCatalog();
  const [selectedSubject, setSelectedSubject] = useState('');
  const [chapterId, setChapterId] = useState(search.get('chapter') || 'all');
  const [activeQuestions, setActiveQuestions] = useState<ArenaQuestion[]>([]);
  const [access, setAccess] = useState<QuizAccess | null>(() => peek<QuizAccess>('quiz-access'));
  const aiAvailability = useAIAvailability();
  const [generating, setGenerating] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [accessRefresh, setAccessRefresh] = useState(0);
  const request = useRef<Selection | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const status = new AbortController();
    void learningRequest('/api/student/quiz-arena', { signal: status.signal })
      .then(data => { keep('quiz-access', data); if (!status.signal.aborted) setAccess(data); })
      .catch(error => { if (!status.signal.aborted) setQuizError(error.message); });
    return () => status.abort();
  }, [accessRefresh]);
  useEffect(() => () => controller.current?.abort(), []);
  const paramDifficulty = search.get('difficulty');
  const paramCount = Number(search.get('count') || '');
  const [difficulty, setDifficulty] = useState<Difficulty>(
    paramDifficulty === 'easy' || paramDifficulty === 'hard' ? paramDifficulty : 'medium',
  );
  const [questionCount, setQuestionCount] = useState<number>(
    Number.isInteger(paramCount) && paramCount >= 1 && paramCount <= 60 ? paramCount : 5,
  );

  // Active quiz state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<Record<number, Feedback>>({});
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [saving, setSaving] = useState(false);
  const mutation = useRef(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Selection | null>(null);
  const me = useMe();

  const subjectId = selectedSubject || course?.subjects.find(subject => subject.slug === search.get('subject'))?.id || course?.subjects[0]?.id || '';
  const chapters = course?.chapters.filter(chapter => chapter.subject_id === subjectId) ?? [];
  const selectedChapter = chapters.some(chapter => chapter.id === chapterId) ? chapterId : 'all';
  const minimum = selectedChapter === 'all' ? chapters.length : 1;
  const locked = Boolean(access?.freeUsed && !access.paid);
  const startQuiz = async (saved?: Selection) => {
    if (controller.current) return;
    const criteria = { subjectId, chapterId: selectedChapter, difficulty, count: questionCount };
    const previous = request.current;
    const retry = previous && previous.subjectId === subjectId && previous.chapterId === selectedChapter &&
      previous.difficulty === difficulty && previous.count === questionCount;
    const selection = saved ?? (retry ? previous : { ...criteria, requestId: crypto.randomUUID() });
    request.current = selection;
    const active = new AbortController();
    controller.current = active;
    setQuizError('');
    setGenerating(true);
    try {
      const data = await learningRequest('/api/student/quiz-arena', {
        method: 'POST', body: JSON.stringify(selection), signal: active.signal,
      });
      setAttemptId(data.requestId);
      setPlaying(selection);
      setActiveQuestions(data.questions);
      setFeedback(data.feedback);
      const firstUnanswered = data.questions.findIndex((_: ArenaQuestion, index: number) => !data.feedback[index]);
      setCurrentIndex(firstUnanswered < 0 ? data.questions.length - 1 : firstUnanswered);
      setChoice(null);
      setCompletion(data.completed);
      setInProgress(true);
    } catch (error) {
      if (!active.signal.aborted) setQuizError(error instanceof Error ? error.message : 'The quiz could not be generated.');
    } finally {
      if (!active.signal.aborted) {
        controller.current = null;
        setGenerating(false);
        setAccessRefresh(value => value + 1);
      }
    }
  };
  const currentQ = activeQuestions[currentIndex];
  const currentFeedback = feedback[currentIndex];
  const readyToFinish = Object.keys(feedback).length === activeQuestions.length;

  async function saveAnswer(action: 'answer' | 'finish') {
    if (mutation.current || !attemptId || (action === 'answer' && choice === null)) return;
    mutation.current = true;
    setSaving(true);
    setQuizError('');
    try {
      const data = await learningRequest('/api/student/quiz-arena', {
        method: 'POST',
        body: JSON.stringify({ action, requestId: attemptId, index: currentIndex, choice }),
      });
      if (action === 'answer') setFeedback(current => ({ ...current, [currentIndex]: data }));
      else {
        setCompletion(data);
        window.dispatchEvent(new Event('student-xp-changed'));
      }
    } catch (error) {
      setQuizError(error instanceof Error ? error.message : 'Your quiz could not be saved. Try again.');
    } finally {
      setSaving(false);
      mutation.current = false;
    }
  }

  function handleNext() {
    if (readyToFinish) {
      void saveAnswer('finish');
      return;
    }
    const next = activeQuestions.findIndex((_, index) => !feedback[index]);
    if (next >= 0) { setCurrentIndex(next); setChoice(null); }
  }

  const restartQuiz = () => {
    setInProgress(false);
    setCurrentIndex(0);
    setChoice(null);
    setFeedback({});
    setCompletion(null);
    setQuizError('');
    setAttemptId(null);
    request.current = null;
    setAccessRefresh(value => value + 1);
  };

  useTopOn(completion ? 'done' : inProgress ? `round ${currentIndex}` : 'setup');
  const subject = course?.subjects.find(item => item.id === (inProgress ? playing?.subjectId : subjectId));
  const opponent = subject?.name ?? 'The syllabus';
  const right = Object.values(feedback).filter(item => item.choice === item.correctAnswer).length;
  const missed = Object.keys(feedback).length - right;
  const unfinished = access?.resume ?? access?.saved ?? null;
  const unfinishedSubject = course?.subjects.find(item => item.id === unfinished?.subjectId)?.name;

  if (inProgress && completion) {
    const share = completion.total ? completion.score / completion.total : 0;
    const won = share >= 0.6;
    return (
      <PageShell bleed>
        <Arena>
          <Verdict
            letter={won ? 'W' : 'L'} happy={won} me={me}
            title={share === 1 ? `${opponent} got destroyed` : won ? `${opponent} got cooked` : `${opponent} cooked you`}
            stats={<>
              <Stat value={`${completion.score} of ${completion.total}`} label="you got right" />
              <Stat value={`${Math.round(share * 100)}%`} label="accuracy" />
              <Stat value={`+${completion.xp}`} label="XP earned" testId="quiz-xp-award" />
            </>}
          >
            <button type="button" className={`${arena.cta} ${arena.mid}`} onClick={restartQuiz}>Run it back</button>
            <Link className={`${arena.cta} ${arena.mid} ${arena.plain}`} href={playing ? `/arena/create?subject=${encodeURIComponent(playing.subjectId)}` : '/arena/create'}>Fight a classmate</Link>
          </Verdict>
          <Below>
            <LockieSays mood={won ? 'smirk' : 'talking'} live={false}>
              {won ? 'Saved to your account. Go one level harder while you are still feeling dangerous.'
                : 'Saved to your account. Ask me to explain this chapter in Guide, then come back for revenge.'}
              {completion.capped && ` That is your ${DAILY_ANSWERS} XP for right answers today. More tomorrow, you menace.`}
            </LockieSays>
          </Below>
        </Arena>
      </PageShell>
    );
  }

  if (inProgress && currentQ) {
    const answered = Boolean(currentFeedback);
    const correct = answered && currentFeedback.choice === currentFeedback.correctAnswer;
    return (
      <PageShell bleed>
        <Arena>
          <h1 className="sr-only">Solo quiz: {opponent}</h1>
          <Stage compact>
            <Scoreboard
              label="Score"
              left={{ who: me, name: me.name, points: right, share: right / activeQuestions.length, info: `${right} right` }}
              right={{ badge: opponent.slice(0, 1), name: opponent, points: missed, share: missed / activeQuestions.length, info: `${missed} got you` }}
              middle={<span aria-label={`Round ${currentIndex + 1} of ${activeQuestions.length}`}>{currentIndex + 1}<small>/{activeQuestions.length}</small></span>}
            />
          </Stage>
          <Below narrow>
            <div className={arena.match}>
              <div className={arena.roundTop}>
                <span className={arena.roundName}>Round {currentIndex + 1} of {activeQuestions.length}</span>
                <RoundDots total={activeQuestions.length} current={currentIndex}
                  results={activeQuestions.map((_, index) => feedback[index] ? feedback[index].choice === feedback[index].correctAnswer : undefined)} />
              </div>
              <h2 className={arena.question}>{currentQ.question_text}</h2>
              <KahootChoices
                options={currentQ.options}
                selectedIndex={currentFeedback?.choice ?? choice}
                correctIndex={currentFeedback?.correctAnswer}
                revealed={answered}
                disabled={saving}
                onSelect={setChoice}
                testIdPrefix="quiz-option"
              />
              <Trouble text={quizError} />
              <div className={arena.foot}>
                <LockieSays mood={!answered ? 'thinking' : correct ? 'thumbsup' : 'concerned'}>
                  <p>{arenaLine(!answered ? 'think' : correct ? 'right' : 'wrong', currentIndex)}</p>
                  {answered && <>
                    <p>{currentFeedback.explanation}</p>
                    <small>From {currentFeedback.source.title}{currentFeedback.source.page ? `, page ${currentFeedback.source.page}` : ''}</small>
                  </>}
                </LockieSays>
                {!answered ? (
                  <button type="button" className={`${arena.cta} ${arena.mid}`} onClick={() => void saveAnswer('answer')} disabled={choice === null || saving}>
                    {saving ? <Loader2 className="animate-spin" size={26} aria-hidden="true" /> : <Lock size={26} strokeWidth={2.8} aria-hidden="true" />} Lock it in
                  </button>
                ) : (
                  <button type="button" className={`${arena.cta} ${arena.mid}`} onClick={handleNext} disabled={saving}>
                    {readyToFinish ? 'See who won' : 'Next round'} <ArrowRight size={28} strokeWidth={2.8} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className={arena.foot}>
                <button type="button" onClick={restartQuiz} disabled={saving} className={arena.quiet}>Leave the fight</button>
                {attemptId && <ReportIssue context={{ page: '/quiz', category: 'quiz', reference: attemptId, questionIndex: currentIndex }} />}
              </div>
            </div>
          </Below>
        </Arena>
      </PageShell>
    );
  }

  return (
    <PageShell bleed>
      <Arena>
        <h1 className="sr-only">Quiz Arena</h1>
        <Stage active="solo">
          <Versus me={me} title={opponent} note={subject ? `${subject.code ? subject.code + ' has' : 'It has'} entered the ring` : undefined} />
        </Stage>
        <Below>
          {(search.get('topic') || search.get('chapter')) && (
            <div className={`${arena.panel} ${arena.notice}`}>
              <span>Lockie picked this fight for you.</span>
              <Link href="/quiz">Pick my own</Link>
            </div>
          )}
          <OpponentPicker
            subjects={course?.subjects ?? []} subject={subjectId} disabled={generating}
            onSubject={id => { setSelectedSubject(id); setChapterId('all'); if (questionCount > 15) setQuestionCount(15); }}
            chapters={chapters} chapter={selectedChapter} everyChapter="all"
            onChapter={id => { setChapterId(id); if (id !== 'all' && questionCount > 15) setQuestionCount(15); }}
          />
          {course && chapters.length === 0 && <p className={arena.soft}>No chapters are published for this subject yet.</p>}
          <div className={arena.two}>
            <LevelPicker value={difficulty} onChange={setDifficulty} disabled={generating} pays={QUIZ_XP} />
            <RoundPicker value={questionCount} onChange={setQuestionCount} disabled={generating}
              options={[5, 10, 15, ...(minimum > 15 && minimum <= 60 ? [minimum] : [])]} />
          </div>
          <Trouble text={quizError || courseError} />
          {aiAvailability.loaded && !aiAvailability.enabled && (
            <p role="status" className={arena.panel}>
              New AI questions are off right now ({aiAvailability.message ?? 'waiting for the admin'}). Quizzes from the question bank still work.
            </p>
          )}
          {questionCount < minimum && !locked && (
            <div className={`${arena.panel} ${arena.notice}`}>
              <span>All chapters need at least {minimum} rounds, so none gets left out.</span>
              {minimum <= 60 && <button type="button" disabled={generating} className={arena.quiet} onClick={() => setQuestionCount(minimum)}>Make it {minimum}</button>}
            </div>
          )}
          <div className={arena.launch}>
            {unfinished && (
              <div className={`${arena.panel} ${arena.unfinished}`}>
                <Face mood={access?.resume ? 'concerned' : 'smirk'} />
                <div>
                  <b>{access?.resume ? 'You left a fight halfway' : 'Your free quiz is still here'}</b>
                  <span className={arena.soft}>{[unfinishedSubject, unfinished.difficulty, `${unfinished.count} rounds`].filter(Boolean).join(', ')}</span>
                </div>
                <button type="button" className={arena.quiet} disabled={generating} onClick={() => void startQuiz(unfinished)}>{access?.resume ? 'Finish it' : 'Open it'}</button>
              </div>
            )}
            {locked ? (
              <Link className={arena.cta} href="/subscription-required">Unlock more fights</Link>
            ) : (
              <button
                type="button" className={arena.cta} onClick={() => void startQuiz()} aria-busy={generating}
                disabled={!access || !chapters.length || generating || questionCount < minimum || questionCount > 60}
              >
                {generating ? <Loader2 className="animate-spin" size={32} aria-hidden="true" /> : <Bell size={32} strokeWidth={2.6} aria-hidden="true" />}
                <span aria-live="polite">{generating ? 'Writing your questions' : 'Ring the bell'}</span>
              </button>
            )}
          </div>
          {locked && <p className={arena.soft}>You have used your free quiz. LOCKD+ opens the rest.</p>}
          {access?.resume && access.saved && access.saved.requestId !== access.resume.requestId && (
            <p><button type="button" className={arena.link} disabled={generating} onClick={() => void startQuiz(access.saved!)}>Open your free quiz again</button></p>
          )}
        </Below>
      </Arena>
    </PageShell>
  );
}
