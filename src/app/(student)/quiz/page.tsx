'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Brain,
  Sparkles,
  Swords,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  Award,
  Loader2,
} from 'lucide-react';
import { ReportIssue } from '@/components/experience/ReportIssue';
import { PageShell } from '@/components/layout/PageShell';
import { useAIAvailability } from '@/components/ai/use-ai-availability';
import { learningRequest, useLearningCatalog } from '@/components/learning/use-learning';
import { Difficulty } from '@/types';

type Selection = { subjectId: string; chapterId: string; difficulty: Difficulty; count: number; requestId: string };
type QuizAccess = { paid: boolean; freeUsed: boolean; saved: Selection | null; resume: Selection | null };
type ArenaQuestion = { question_text: string; options: string[]; difficulty: Difficulty };
type Feedback = { choice: number; correctAnswer: number; explanation: string; source: { title: string; page: number | null } };
type Completion = { score: number; total: number; xp: number };

export default function QuizArenaPage() {
  return <Suspense fallback={<p>Loading Quiz Arena…</p>}><QuizArena /></Suspense>;
}

function QuizArena() {
  const search = useSearchParams();
  const [inProgress, setInProgress] = useState(false);
  const { data: course, error: courseError } = useLearningCatalog();
  const [selectedSubject, setSelectedSubject] = useState('');
  const [chapterId, setChapterId] = useState(search.get('chapter') || 'all');
  const [activeQuestions, setActiveQuestions] = useState<ArenaQuestion[]>([]);
  const [access, setAccess] = useState<QuizAccess | null>(null);
  const aiAvailability = useAIAvailability();
  const [generating, setGenerating] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [accessRefresh, setAccessRefresh] = useState(0);
  const request = useRef<Selection | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const status = new AbortController();
    void learningRequest('/api/student/quiz-arena', { signal: status.signal })
      .then(data => { if (!status.signal.aborted) setAccess(data); })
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

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[var(--accent)] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5" />
              <span>Self-Paced Mastery</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text)] tracking-tight">
              Solo Quiz Arena
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-2)] mt-1">
              Reinforce university topics with instant-feedback practice questions and detailed explanations.
            </p>
          </div>

          <Link
            href="/arena"
            className="px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--accent)] text-xs font-bold text-[var(--text)] hover:text-[var(--accent)] transition-all flex items-center gap-2 self-start sm:self-auto"
          >
            <Swords className="w-4 h-4 text-[var(--accent)]" />
            <span>Switch to 1v1 Battle Arena</span>
          </Link>
        </div>

        {!inProgress ? (
          /* Quiz Setup Card */
          <div className="max-w-xl mx-auto p-6 sm:p-8 rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[var(--text)]">Configure Your Practice Session</h2>
              <p className="text-xs text-[var(--text-2)]">Select your topic, difficulty, and question count.</p>
            </div>
            {(search.get('topic') || search.get('chapter')) && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--blue)]/30 bg-[var(--blue-soft)] px-3 py-2 text-xs text-[var(--text)]">
                <span>Prefilled from Guide Mode</span>
                <Link href="/quiz" className="font-semibold text-[var(--blue-strong)] underline">
                  Reset
                </Link>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label htmlFor="quiz-subject-select" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Subject & Syllabus
                </label>
                <select
                  id="quiz-subject-select"
                  aria-label="Subject"
                  disabled={generating}
                  value={subjectId}
                  onChange={(e) => { setSelectedSubject(e.target.value); setChapterId('all'); if (questionCount > 15) setQuestionCount(15); }}
                  className="min-h-11 w-full bg-[var(--bg)] border border-[var(--line)] rounded-xl px-3 py-2 text-xs text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                >
                  {course?.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="quiz-chapter-select" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Chapter
                </label>
                <select id="quiz-chapter-select" aria-label="Chapter" className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
                  value={selectedChapter} disabled={generating || !chapters.length} onChange={event => {
                    setChapterId(event.target.value);
                    if (event.target.value !== 'all' && questionCount > 15) setQuestionCount(15);
                  }}>
                  <option value="all">All chapters</option>
                  {chapters.map(chapter => <option key={chapter.id} value={chapter.id}>
                    Chapter {chapter.display_label?.trim() || chapter.unit_number} · {chapter.name}
                  </option>)}
                </select>
                {chapters.length === 0 && <p className="mt-2 text-xs text-[var(--text-2)]">No published chapters are available.</p>}
              </div>

              <div>
                <span id="quiz-difficulty-label" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Difficulty
                </span>
                <div role="radiogroup" aria-labelledby="quiz-difficulty-label" className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={difficulty === d}
                      disabled={generating} onClick={() => setDifficulty(d)}
                      className={`min-h-11 py-2 px-3 rounded-xl text-xs font-bold uppercase transition-all ${
                        difficulty === d
                          ? 'bg-[var(--accent)] text-[var(--on-accent)] shadow-sm'
                          : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span id="quiz-count-label" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Question Count
                </span>
                <div role="radiogroup" aria-labelledby="quiz-count-label" className="grid grid-cols-3 gap-2">
                  {[5, 10, 15, ...(minimum > 15 && minimum <= 60 ? [minimum] : [])].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      aria-pressed={questionCount === cnt}
                      disabled={generating} onClick={() => setQuestionCount(cnt)}
                      className={`min-h-11 py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                        questionCount === cnt
                          ? 'bg-[var(--accent)] text-[var(--on-accent)] shadow-sm'
                          : 'bg-[var(--bg)] border border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)]'
                      }`}
                    >
                      {cnt} Questions
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {(quizError || courseError) && <p role="alert" className="text-sm text-[var(--danger)]">{quizError || courseError}</p>}
            {aiAvailability.loaded && !aiAvailability.enabled && (
              <p role="status" className="rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--warning)]">
                Live AI quiz generation is temporarily unavailable ({aiAvailability.message ?? 'pending administrator approval'}). Reviewed question-bank quizzes remain available where published.
              </p>
            )}
            {access?.freeUsed && !access.paid && <div className="flex flex-wrap items-center gap-3 text-sm">
              <p>Your free quiz has been used.</p>
              <Link className="text-[var(--accent)] underline" href="/subscription-required">Subscribe for more quizzes</Link>
            </div>}
            {access?.resume && <button disabled={generating} type="button" className="rounded-lg border border-[var(--line-strong)] px-3 py-2 text-sm" onClick={() => void startQuiz(access.resume!)}>Resume saved quiz</button>}
            {access?.saved && access.saved.requestId !== access.resume?.requestId && <button disabled={generating} type="button" className="rounded-lg border border-[var(--line-strong)] px-3 py-2 text-sm" onClick={() => void startQuiz(access.saved!)}>Reopen free quiz</button>}
            {questionCount < minimum && !locked && <p className="text-sm">
              Choose at least {minimum} questions to cover every chapter. {minimum <= 60 && <button type="button" disabled={generating} className="text-[var(--accent)] underline"
                onClick={() => setQuestionCount(minimum)}>Use {minimum} questions</button>}
            </p>}
            {!locked && (
              <div className="space-y-2">
                <button
                  disabled={!access || !chapters.length || generating || questionCount < minimum || questionCount > 60}
                  onClick={() => void startQuiz()}
                  className={`w-full py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 ${
                    generating
                      ? 'bg-[var(--surface-3)] border border-[var(--accent)] text-[var(--accent)] cursor-wait'
                      : 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent)]/90 disabled:opacity-50'
                  }`}
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{generating ? 'Generating quiz…' : 'Start Practice Session'}</span>
                </button>
                {generating && (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg)]" aria-hidden="true">
                    <div className="h-full w-2/5 rounded-full bg-[var(--accent)] animate-pulse mx-auto" />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : !completion ? (
          /* Active Question Card */
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Progress header */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-2)] font-medium">
                Question <span className="text-[var(--text)] font-bold">{currentIndex + 1}</span> of{' '}
                {activeQuestions.length}
              </span>
              <span className="text-xs uppercase font-bold text-[var(--accent)] px-2 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent)]">
                {currentQ.difficulty}
              </span>
            </div>

            <div className="w-full h-1.5 bg-[var(--surface)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                style={{
                  width: `${((currentIndex + 1) / activeQuestions.length) * 100}%`,
                }}
              />
            </div>

            <div className="p-6 sm:p-8 rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl space-y-6">
              <div className="space-y-1">
                <span className="text-xs text-[var(--text-2)] uppercase font-bold tracking-wider">
                  Practice question
                </span>
                <h2 className="text-base sm:text-lg font-bold text-[var(--text)] leading-relaxed">
                  {currentQ.question_text}
                </h2>
              </div>

              {attemptId && <ReportIssue context={{ page: '/quiz', category: 'quiz', reference: attemptId, questionIndex: currentIndex }} />}

              {/* 4 Choices */}
              <div className="space-y-2.5">
                {currentQ.options.map((opt, oIdx) => {
                  const isSelected = (currentFeedback?.choice ?? choice) === oIdx;
                  const isSubmittedCurrent = Boolean(currentFeedback);
                  const isCorrect = oIdx === currentFeedback?.correctAnswer;

                  let borderClass = 'border-[var(--line)] hover:border-[var(--line-strong)] bg-[var(--bg)]';
                  if (isSelected && !isSubmittedCurrent) {
                    borderClass = 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--text)]';
                  } else if (isSubmittedCurrent) {
                    if (isCorrect) {
                      borderClass = 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success-text)] font-semibold';
                    } else if (isSelected && !isCorrect) {
                      borderClass = 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger-text)]';
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      data-testid={`quiz-option-${oIdx}`}
                      onClick={() => setChoice(oIdx)}
                      disabled={isSubmittedCurrent || saving}
                      className={`w-full p-4 rounded-xl border text-left text-xs transition-all flex items-center justify-between gap-3 ${borderClass}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-lg bg-[var(--surface-3)] flex items-center justify-center font-mono font-bold text-xs shrink-0 text-[var(--text-2)]">
                          {['A', 'B', 'C', 'D'][oIdx]}
                        </span>
                        <span>{opt}</span>
                      </div>
                      {isSubmittedCurrent && isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
                      )}
                      {isSubmittedCurrent && isSelected && !isCorrect && (
                        <XCircle className="w-4 h-4 text-[var(--danger)] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Rationale / Explanation reveal */}
              {currentFeedback && (
                <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-1.5 animate-in fade-in duration-300">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--blue)]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Explanation & Pedagogical Rationale</span>
                  </div>
                  <p className="text-xs text-[var(--text-2)] leading-relaxed">
                    {currentFeedback.explanation}
                    <span className="mt-2 block text-xs text-[var(--text-2)]">Source: {currentFeedback.source.title}{currentFeedback.source.page ? ` · page ${currentFeedback.source.page}` : ''}</span>
                  </p>
                </div>
              )}

              {quizError && <p role="alert" className="text-sm text-[var(--danger-text)]">{quizError}</p>}
              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={restartQuiz}
                  disabled={saving}
                  className="text-xs text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Quit Practice</span>
                </button>

                {!currentFeedback ? (
                  <button
                    onClick={() => void saveAnswer('answer')}
                    disabled={choice === null || saving}
                    className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-bold text-xs hover:bg-[var(--accent)]/90 transition-colors disabled:opacity-50"
                  >
                    Check Answer
                  </button>
                ) : (
                  <button
                    onClick={handleNext}
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-bold text-xs hover:bg-[var(--accent)]/90 transition-colors flex items-center gap-1.5"
                  >
                    <span>
                      {readyToFinish ? 'Finish Quiz' : 'Next Question'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Final Results View */
          <div className="max-w-md mx-auto p-6 sm:p-8 rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-center space-y-6 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)] flex items-center justify-center text-[var(--accent-text)] mx-auto">
              <Award className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-extrabold text-[var(--text)]">Practice Complete!</h2>
              <p className="text-xs text-[var(--text-2)]">
                Your score and XP have been saved to your account.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-around">
              <div>
                <div className="text-2xl font-black text-[var(--blue)]">
                  {completion.score} / {completion.total}
                </div>
                <div className="text-xs text-[var(--text-2)] uppercase font-bold">Accuracy</div>
              </div>
              <div className="w-px h-8 bg-[var(--line)]" />
              <div>
                <div data-testid="quiz-xp-award" className="text-2xl font-black text-[var(--accent-text)]">
                  +{completion.xp}
                </div>
                <div className="text-xs text-[var(--text-2)] uppercase font-bold">XP Awarded</div>
              </div>
            </div>


            <div className="flex gap-3">
              <button
                onClick={restartQuiz}
                className="flex-1 py-3 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] hover:border-[var(--blue)] text-xs font-bold text-[var(--text)] transition-colors"
              >
                Practice Again
              </button>
              <Link
                href={subjectId ? `/arena/create?subject=${encodeURIComponent(subjectId)}` : '/arena/create'}
                className="flex-1 min-h-11 py-3 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-bold text-xs hover:bg-[var(--accent)]/90 transition-colors flex items-center justify-center gap-1.5"
              >
                <Swords className="w-4 h-4" />
                <span>Try 1v1 Battle</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

