'use client';

import React, { useState, useEffect, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Swords,
  Clock,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Trophy,
  Users,
  Zap,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_ACCOUNTING_QUESTIONS } from '@/lib/demo-data';

interface PageProps {
  params: Promise<{ roomId: string }>;
}

type MatchPhase = 'lobby' | 'countdown' | 'in_question' | 'reveal' | 'finished';

export default function BattleRoomPage({ params }: PageProps) {
  const { roomId } = use(params);
  const router = useRouter();

  // Match Configuration
  const subjectName = 'Financial Accounting';
  const topicName = 'Journal Entries';
  const totalQuestions = 10;
  const timeLimit = 30; // seconds per question

  // Match State
  const [phase, setPhase] = useState<MatchPhase>('lobby');
  const [player1Ready, setPlayer1Ready] = useState(false);
  const [player2Ready, setPlayer2Ready] = useState(false);
  const [countdown, setCountdown] = useState(3);

  // Active question loop state
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(timeLimit);
  const [p1Answer, setP1Answer] = useState<number | null>(null);
  const [p2Answer, setP2Answer] = useState<number | null>(null);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [revealCountdown, setRevealCountdown] = useState(4);

  const currentQuestion = DEMO_ACCOUNTING_QUESTIONS[currentQuestionIndex] || DEMO_ACCOUNTING_QUESTIONS[0];

  // 1. Lobby Phase Simulation: Player 2 automatically connects and readies up when P1 is ready
  const togglePlayer1Ready = () => {
    const nextState = !player1Ready;
    setPlayer1Ready(nextState);

    if (nextState) {
      // Simulate opponent readying up 1 second later
      setTimeout(() => {
        setPlayer2Ready(true);
      }, 1000);
    } else {
      setPlayer2Ready(false);
    }
  };

  // 2. Start Countdown when both players are ready
  useEffect(() => {
    if (phase === 'lobby' && player1Ready && player2Ready) {
      setPhase('countdown');
      setCountdown(3);
    }
  }, [phase, player1Ready, player2Ready]);

  // Countdown timer
  useEffect(() => {
    if (phase === 'countdown') {
      if (countdown > 0) {
        const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        return () => clearTimeout(timer);
      } else {
        // Start match
        setPhase('in_question');
        setTimeLeft(timeLimit);
        setP1Answer(null);
        setP2Answer(null);
      }
    }
  }, [phase, countdown]);

  // 3. Question timer loop
  useEffect(() => {
    if (phase === 'in_question') {
      if (timeLeft > 0) {
        const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);

        // Simulate opponent answering naturally between second 5 and 18
        if (p2Answer === null && timeLeft === 24) {
          // Player 2 submits answer (80% correct probability)
          const p2Choice =
            Math.random() > 0.2
              ? currentQuestion.correct_answer
              : (currentQuestion.correct_answer + 1) % 4;
          setP2Answer(p2Choice);
        }

        return () => clearTimeout(timer);
      } else {
        // Timer ran out! Move to reveal phase
        handleReveal();
      }
    }
  }, [phase, timeLeft, p2Answer, currentQuestion]);

  // Check if both answered to immediately trigger reveal without waiting full 30s
  useEffect(() => {
    if (phase === 'in_question' && p1Answer !== null && p2Answer !== null) {
      const delay = setTimeout(() => {
        handleReveal();
      }, 500);
      return () => clearTimeout(delay);
    }
  }, [phase, p1Answer, p2Answer]);

  const handleSelectOption = (idx: number) => {
    if (phase !== 'in_question' || p1Answer !== null) return;
    setP1Answer(idx);
  };

  const handleReveal = () => {
    setPhase('reveal');
    setRevealCountdown(4);

    // Calculate authoritative scores
    const p1Correct = p1Answer === currentQuestion.correct_answer;
    const p2Correct = p2Answer === currentQuestion.correct_answer;

    if (p1Correct) {
      setP1Score((prev) => prev + 100);
    }
    if (p2Correct) {
      setP2Score((prev) => prev + 100);
    }
  };

  // 4. Reveal phase countdown to advance to next question
  useEffect(() => {
    if (phase === 'reveal') {
      if (revealCountdown > 0) {
        const timer = setTimeout(() => setRevealCountdown(revealCountdown - 1), 1000);
        return () => clearTimeout(timer);
      } else {
        // Advance question or finish match
        if (currentQuestionIndex < totalQuestions - 1) {
          setCurrentQuestionIndex((prev) => prev + 1);
          setPhase('in_question');
          setTimeLeft(timeLimit);
          setP1Answer(null);
          setP2Answer(null);
        } else {
          // Finished all 10 questions!
          setPhase('finished');
          // Navigate to authoritative results
          const winner =
            p1Score > p2Score ? 'player1' : p1Score < p2Score ? 'player2' : 'tie';
          router.push(
            `/arena/${roomId}/results?p1Score=${p1Score}&p2Score=${p2Score}&winner=${winner}`
          );
        }
      }
    }
  }, [phase, revealCountdown, currentQuestionIndex, totalQuestions, p1Score, p2Score, roomId, router]);

  return (
    <PageShell>
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Room Header & Realtime Sync Bar */}
        <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#B6F36A] text-black font-black flex items-center justify-center text-xs">
              1v1
            </div>
            <div>
              <div className="text-xs font-bold text-[#F1F2F4] flex items-center gap-2">
                <span>Room {roomId}</span>
                <span className="w-2 h-2 rounded-full bg-[#4ADE80] animate-pulse" />
              </div>
              <div className="text-[10px] text-[#9B9CAA]">
                {subjectName} • {topicName} • 10 Questions
              </div>
            </div>
          </div>

          {/* Live Scoreboard */}
          <div className="flex items-center gap-4 bg-[#1D1F26] px-4 py-2 rounded-xl border border-[#2A2C35]">
            <div className="text-center">
              <div className="text-[10px] text-[#9B9CAA]">You (Adi)</div>
              <div className="text-sm font-black text-[#B6F36A]">{p1Score}</div>
            </div>
            <span className="text-xs font-bold text-[#9B9CAA]">vs</span>
            <div className="text-center">
              <div className="text-[10px] text-[#9B9CAA]">Opponent (Rohan)</div>
              <div className="text-sm font-black text-[#A78BFA]">{p2Score}</div>
            </div>
          </div>
        </div>

        {/* 1. LOBBY PHASE */}
        {phase === 'lobby' && (
          <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-6 shadow-2xl">
            <div className="text-center space-y-1">
              <span className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider">
                Waiting Lobby
              </span>
              <h1 className="text-2xl font-extrabold text-[#F1F2F4]">
                1v1 Head-to-Head Challenge
              </h1>
              <p className="text-xs text-[#9B9CAA]">
                Both players must confirm ready status to initiate the synchronized countdown.
              </p>
            </div>

            {/* Players Ready Status Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Player 1 (You) */}
              <div className="p-5 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#B6F36A]/20 border border-[#B6F36A]/40 flex items-center justify-center font-bold text-sm text-[#B6F36A]">
                    A
                  </div>
                  <div>
                    <div className="font-bold text-xs text-[#F1F2F4]">Aditya (You)</div>
                    <div className="text-[10px] text-[#9B9CAA]">TAPMI BBA &apos;26 • Host</div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    player1Ready
                      ? 'bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30'
                      : 'bg-[#2A2C35] text-[#9B9CAA]'
                  }`}
                >
                  {player1Ready ? 'READY' : 'NOT READY'}
                </span>
              </div>

              {/* Player 2 (Opponent) */}
              <div className="p-5 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#A78BFA]/20 border border-[#A78BFA]/40 flex items-center justify-center font-bold text-sm text-[#A78BFA]">
                    R
                  </div>
                  <div>
                    <div className="font-bold text-xs text-[#F1F2F4]">Rohan V.</div>
                    <div className="text-[10px] text-[#9B9CAA]">TAPMI BBA &apos;26 • Opponent</div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    player2Ready
                      ? 'bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30'
                      : 'bg-[#2A2C35] text-[#9B9CAA]'
                  }`}
                >
                  {player2Ready ? 'READY' : 'WAITING'}
                </span>
              </div>
            </div>

            {/* Ready Up Button */}
            <button
              onClick={togglePlayer1Ready}
              className={`w-full py-3.5 rounded-xl font-bold text-xs transition-all shadow-lg flex items-center justify-center gap-2 ${
                player1Ready
                  ? 'bg-[#111218] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#F1F2F4]'
                  : 'bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black shadow-[0_0_20px_rgba(182,243,106,0.3)]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{player1Ready ? 'Cancel Ready' : "I'm Ready — Lock In"}</span>
            </button>
          </div>
        )}

        {/* 2. SYNCHRONIZED COUNTDOWN PHASE */}
        {phase === 'countdown' && (
          <div className="p-16 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/50 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-widest">
              Synchronizing Clocks
            </div>
            <div className="text-7xl font-black text-[#F1F2F4] tracking-tight">
              {countdown > 0 ? countdown : 'LOCK IN!'}
            </div>
            <p className="text-xs text-[#9B9CAA]">
              Get ready. 10 questions. 30 seconds each.
            </p>
          </div>
        )}

        {/* 3. ACTIVE QUESTION & 4. REVEAL PHASES */}
        {(phase === 'in_question' || phase === 'reveal') && (
          <div className="space-y-4">
            {/* Header: Question Progress & 30s Countdown Ring */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#9B9CAA]">
                Question{' '}
                <span className="text-[#F1F2F4] font-bold">{currentQuestionIndex + 1}</span> of{' '}
                {totalQuestions}
              </span>

              {/* Timer indicator */}
              <div
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-mono font-bold ${
                  timeLeft <= 5
                    ? 'bg-[#F87171]/20 border-[#F87171] text-[#F87171] animate-pulse'
                    : 'bg-[#1D1F26] border-[#2A2C35] text-[#B6F36A]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{timeLeft}s</span>
              </div>
            </div>

            {/* Time progress bar */}
            <div className="w-full h-1.5 bg-[#1D1F26] rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 ${
                  timeLeft <= 5 ? 'bg-[#F87171]' : 'bg-[#B6F36A]'
                }`}
                style={{ width: `${(timeLeft / timeLimit) * 100}%` }}
              />
            </div>

            {/* Question Card */}
            <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
              <div className="space-y-1">
                <span className="text-[10px] text-[#A78BFA] uppercase font-bold tracking-wider">
                  Journal Entry Mechanic
                </span>
                <h2 className="text-base sm:text-lg font-bold text-[#F1F2F4] leading-relaxed">
                  {currentQuestion.question_text}
                </h2>
              </div>

              {/* 4 Answer Options */}
              <div className="space-y-2.5">
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelectedByP1 = p1Answer === optIdx;
                  const isCorrect = optIdx === currentQuestion.correct_answer;

                  let borderClass = 'border-[#2A2C35] hover:border-[#3A3C45] bg-[#111218]';

                  if (phase === 'in_question') {
                    if (isSelectedByP1) {
                      borderClass = 'border-[#B6F36A] bg-[#B6F36A]/10 text-[#F1F2F4] font-semibold';
                    }
                  } else if (phase === 'reveal') {
                    if (isCorrect) {
                      borderClass = 'border-[#4ADE80] bg-[#4ADE80]/15 text-[#4ADE80] font-bold';
                    } else if (isSelectedByP1 && !isCorrect) {
                      borderClass = 'border-[#F87171] bg-[#F87171]/15 text-[#F87171]';
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      onClick={() => handleSelectOption(optIdx)}
                      disabled={p1Answer !== null || phase === 'reveal'}
                      className={`w-full p-4 rounded-xl border text-left text-xs transition-all flex items-center justify-between gap-3 ${borderClass}`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-lg bg-[#252832] flex items-center justify-center font-mono font-bold text-[11px] shrink-0 text-[#9B9CAA]">
                          {['A', 'B', 'C', 'D'][optIdx]}
                        </span>
                        <span>{option}</span>
                      </div>

                      {phase === 'reveal' && isCorrect && (
                        <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      )}
                      {phase === 'reveal' && isSelectedByP1 && !isCorrect && (
                        <XCircle className="w-4 h-4 text-[#F87171] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Status footer inside card */}
              <div className="pt-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#9B9CAA]">Opponent:</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      p2Answer !== null
                        ? 'bg-[#A78BFA]/20 text-[#A78BFA]'
                        : 'bg-[#2A2C35] text-[#9B9CAA]'
                    }`}
                  >
                    {p2Answer !== null ? 'LOCKED IN' : 'THINKING...'}
                  </span>
                </div>

                <div className="text-[11px] text-[#9B9CAA]">
                  {p1Answer !== null ? 'Answer Submitted' : 'Choose your answer'}
                </div>
              </div>

              {/* Reveal Explanation Box */}
              {phase === 'reveal' && (
                <div className="p-4 rounded-xl bg-[#111218] border border-[#4ADE80]/30 space-y-2 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#4ADE80] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Authoritative Rationale</span>
                    </span>
                    <span className="text-[10px] text-[#9B9CAA]">
                      Next question in {revealCountdown}s...
                    </span>
                  </div>
                  <p className="text-xs text-[#9B9CAA] leading-relaxed">
                    {currentQuestion.explanation}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

