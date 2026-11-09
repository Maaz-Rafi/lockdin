'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import {
  Brain,
  Sparkles,
  Swords,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  Clock,
  Zap,
  Award,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_ACCOUNTING_QUESTIONS, DEMO_SUBJECTS } from '@/lib/demo-data';
import { Difficulty } from '@/types';
import { usePracticeXpStore } from '@/lib/use-practice-xp';

export default function QuizArenaPage() {
  const practiceXpStore = usePracticeXpStore();
  const [inProgress, setInProgress] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState('accounting');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [questionCount, setQuestionCount] = useState<number>(5);

  // Active quiz state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [isSubmitted, setIsSubmitted] = useState<Record<number, boolean>>({});
  const [quizFinished, setQuizFinished] = useState(false);
  const attemptId = useRef<string | null>(null);
  const [xpAward, setXpAward] = useState<{ saved: boolean; amount: number } | null>(null);

  const startQuiz = () => {
    attemptId.current = crypto.randomUUID();
    setXpAward(null);
    setInProgress(true);
  };

  const activeQuestions = DEMO_ACCOUNTING_QUESTIONS.slice(0, questionCount);
  const currentQ = activeQuestions[currentIndex];

  const handleSelectOption = (optIndex: number) => {
    if (isSubmitted[currentIndex]) return;
    setSelectedAnswers({ ...selectedAnswers, [currentIndex]: optIndex });
  };

  const handleCheckAnswer = () => {
    if (selectedAnswers[currentIndex] === undefined) return;
    setIsSubmitted({ ...isSubmitted, [currentIndex]: true });
  };

  const handleNext = () => {
    if (quizFinished || !isSubmitted[currentIndex]) return;
    if (currentIndex < activeQuestions.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      if (!attemptId.current) return;
      setXpAward(practiceXpStore.recordCompletion({
        attemptId: attemptId.current,
        correctAnswers: calculateScore(),
        questionCount: activeQuestions.length,
      }));
      setQuizFinished(true);
    }
  };

  const calculateScore = () => {
    let correct = 0;
    activeQuestions.forEach((q, idx) => {
      if (selectedAnswers[idx] === q.correct_answer) {
        correct++;
      }
    });
    return correct;
  };

  const restartQuiz = () => {
    setInProgress(false);
    setCurrentIndex(0);
    setSelectedAnswers({});
    setIsSubmitted({});
    setQuizFinished(false);
    setXpAward(null);
    attemptId.current = null;
  };

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5" />
              <span>Self-Paced Mastery</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              Solo Quiz Arena
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
              Reinforce university topics with instant-feedback practice questions and detailed explanations.
            </p>
          </div>

          <Link
            href="/arena"
            className="px-4 py-2.5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] transition-all flex items-center gap-2 self-start sm:self-auto"
          >
            <Swords className="w-4 h-4 text-[#B6F36A]" />
            <span>Switch to 1v1 Battle Arena</span>
          </Link>
        </div>

        {!inProgress ? (
          /* Quiz Setup Card */
          <div className="max-w-xl mx-auto p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#F1F2F4]">Configure Your Practice Session</h2>
              <p className="text-xs text-[#9B9CAA]">Select your topic, difficulty, and question count.</p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Subject & Syllabus
                </label>
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                >
                  {DEMO_SUBJECTS.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Target Topic
                </label>
                <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs font-semibold text-[#F1F2F4] flex items-center justify-between">
                  <span>Unit 1: Journal Entries & Adjustments</span>
                  <span className="text-[10px] text-[#B6F36A] font-bold">10 Seeded MCQs</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Difficulty
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold uppercase transition-all ${
                        difficulty === d
                          ? 'bg-[#A78BFA] text-black shadow-sm'
                          : 'bg-[#111218] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#F1F2F4]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Question Count
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[5, 10, 15].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setQuestionCount(cnt)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                        questionCount === cnt
                          ? 'bg-[#B6F36A] text-black shadow-sm'
                          : 'bg-[#111218] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#F1F2F4]'
                      }`}
                    >
                      {cnt} Questions
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={startQuiz}
              className="w-full py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(182,243,106,0.3)]"
            >
              <Sparkles className="w-4 h-4" />
              <span>Start Practice Session</span>
            </button>
          </div>
        ) : !quizFinished ? (
          /* Active Question Card */
          <div className="max-w-2xl mx-auto space-y-4">
            {/* Progress header */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9B9CAA] font-medium">
                Question <span className="text-[#F1F2F4] font-bold">{currentIndex + 1}</span> of{' '}
                {activeQuestions.length}
              </span>
              <span className="text-[11px] uppercase font-bold text-[#A78BFA] px-2 py-0.5 rounded bg-[#A78BFA]/15 border border-[#A78BFA]/30">
                {currentQ.difficulty}
              </span>
            </div>

            <div className="w-full h-1.5 bg-[#1D1F26] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B6F36A] rounded-full transition-all duration-300"
                style={{
                  width: `${((currentIndex + 1) / activeQuestions.length) * 100}%`,
                }}
              />
            </div>

            <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
              <div className="space-y-1">
                <span className="text-[10px] text-[#9B9CAA] uppercase font-bold tracking-wider">
                  Financial Accounting • Journal Entries
                </span>
                <h2 className="text-base sm:text-lg font-bold text-[#F1F2F4] leading-relaxed">
                  {currentQ.question_text}
                </h2>
              </div>

              {/* 4 Choices */}
              <div className="space-y-2.5">
                {currentQ.options.map((opt, oIdx) => {
                  const isSelected = selectedAnswers[currentIndex] === oIdx;
                  const isSubmittedCurrent = isSubmitted[currentIndex];
                  const isCorrect = oIdx === currentQ.correct_answer;

                  let borderClass = 'border-[#2A2C35] hover:border-[#3A3C45] bg-[#111218]';
                  if (isSelected && !isSubmittedCurrent) {
                    borderClass = 'border-[#B6F36A] bg-[#B6F36A]/10 text-[#F1F2F4]';
                  } else if (isSubmittedCurrent) {
                    if (isCorrect) {
                      borderClass = 'border-[#4ADE80] bg-[#4ADE80]/15 text-[#4ADE80] font-semibold';
                    } else if (isSelected && !isCorrect) {
                      borderClass = 'border-[#F87171] bg-[#F87171]/15 text-[#F87171]';
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      data-testid={`quiz-option-${oIdx}`}
                      onClick={() => handleSelectOption(oIdx)}
                      disabled={isSubmittedCurrent}
                      className={`w-full p-4 rounded-xl border text-left text-xs transition-all flex items-center justify-between gap-3 ${borderClass}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-lg bg-[#252832] flex items-center justify-center font-mono font-bold text-[11px] shrink-0 text-[#9B9CAA]">
                          {['A', 'B', 'C', 'D'][oIdx]}
                        </span>
                        <span>{opt}</span>
                      </div>
                      {isSubmittedCurrent && isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      )}
                      {isSubmittedCurrent && isSelected && !isCorrect && (
                        <XCircle className="w-4 h-4 text-[#F87171] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Rationale / Explanation reveal */}
              {isSubmitted[currentIndex] && (
                <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-1.5 animate-in fade-in duration-300">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#B6F36A]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Explanation & Pedagogical Rationale</span>
                  </div>
                  <p className="text-xs text-[#9B9CAA] leading-relaxed">
                    {currentQ.explanation}
                  </p>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  onClick={restartQuiz}
                  className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4] flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Quit Practice</span>
                </button>

                {!isSubmitted[currentIndex] ? (
                  <button
                    onClick={handleCheckAnswer}
                    disabled={selectedAnswers[currentIndex] === undefined}
                    className="px-5 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors disabled:opacity-50"
                  >
                    Check Answer
                  </button>
                ) : (
                  <button
                    onClick={handleNext}
                    className="px-5 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors flex items-center gap-1.5"
                  >
                    <span>
                      {currentIndex === activeQuestions.length - 1 ? 'Finish Quiz' : 'Next Question'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Final Results View */
          <div className="max-w-md mx-auto p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] text-center space-y-6 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-[#B6F36A]/10 border border-[#B6F36A]/30 flex items-center justify-center text-[#B6F36A] mx-auto">
              <Award className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-extrabold text-[#F1F2F4]">Practice Complete!</h2>
              <p className="text-xs text-[#9B9CAA]">
                Here is your accuracy breakdown for Financial Accounting: Journal Entries.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-around">
              <div>
                <div className="text-2xl font-black text-[#B6F36A]">
                  {calculateScore()} / {activeQuestions.length}
                </div>
                <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Accuracy</div>
              </div>
              <div className="w-px h-8 bg-[#2A2C35]" />
              <div>
                <div data-testid="quiz-xp-award" className="text-2xl font-black text-[#A78BFA]">
                  +{xpAward?.amount ?? 0}
                </div>
                <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">{xpAward?.saved ? 'XP Awarded' : 'XP Earned (Not Saved)'}</div>
              </div>
            </div>

            {xpAward && !xpAward.saved && (
              <p role="alert" className="text-sm text-[#FF826C]">Your quiz is complete, but the XP reward could not be saved in this browser. Your profile total has not increased. Allow site storage before starting another practice.</p>
            )}

            <div className="flex gap-3">
              <button
                onClick={restartQuiz}
                className="flex-1 py-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#F1F2F4] text-xs font-bold text-[#F1F2F4] transition-colors"
              >
                Practice Again
              </button>
              <Link
                href="/arena/create?subject=accounting"
                className="flex-1 py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors flex items-center justify-center gap-1.5"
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

