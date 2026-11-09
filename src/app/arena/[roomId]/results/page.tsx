'use client';

import React, { useEffect, use, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Trophy,
  Swords,
  Award,
  Zap,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_ACCOUNTING_QUESTIONS } from '@/lib/demo-data';

interface PageProps {
  params: Promise<{ roomId: string }>;
}

function BattleResultsContent({ roomId }: { roomId: string }) {
  const searchParams = useSearchParams();

  const p1Score = parseInt(searchParams.get('p1Score') || '800', 10);
  const p2Score = parseInt(searchParams.get('p2Score') || '700', 10);
  const winner = searchParams.get('winner') || (p1Score > p2Score ? 'player1' : 'player2');

  const isWin = winner === 'player1';
  const isTie = winner === 'tie';
  const xpEarned = isWin ? 50 : isTie ? 25 : 10;

  // Trigger celebration confetti on mount if student won
  useEffect(() => {
    if (isWin && typeof window !== 'undefined') {
      import('canvas-confetti').then((confettiModule) => {
        const confetti = confettiModule.default;
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#B6F36A', '#A78BFA', '#FF826C'],
        });
      });
    }
  }, [isWin]);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Victory / Defeat Header Card */}
      <div
        className={`p-8 rounded-2xl border text-center space-y-4 shadow-2xl relative overflow-hidden ${
          isWin
            ? 'bg-gradient-to-b from-[#182514] to-[#1D1F26] border-[#B6F36A]/50'
            : isTie
            ? 'bg-gradient-to-b from-[#242114] to-[#1D1F26] border-[#FBBF24]/50'
            : 'bg-gradient-to-b from-[#251616] to-[#1D1F26] border-[#F87171]/50'
        }`}
      >
        <div
          className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-lg ${
            isWin
              ? 'bg-[#B6F36A] text-black shadow-[0_0_25px_rgba(182,243,106,0.4)]'
              : isTie
              ? 'bg-[#FBBF24] text-black'
              : 'bg-[#F87171] text-black'
          }`}
        >
          <Trophy className="w-8 h-8" />
        </div>

        <div className="space-y-1">
          <span
            className={`text-xs uppercase font-bold tracking-widest ${
              isWin ? 'text-[#B6F36A]' : isTie ? 'text-[#FBBF24]' : 'text-[#F87171]'
            }`}
          >
            1v1 Match Finalized • Room {roomId}
          </span>
          <h1 className="text-3xl font-black text-[#F1F2F4]">
            {isWin ? 'Victory! You Locked In.' : isTie ? 'Honorary Draw!' : 'Match Defeat — GG!'}
          </h1>
          <p className="text-xs text-[#9B9CAA]">
            Financial Accounting • Journal Entries • 10 Questions
          </p>
        </div>

        {/* Authoritative Scores & XP Box */}
        <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-center">
          <div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Your Score</div>
            <div className="text-2xl font-black text-[#B6F36A] mt-0.5">{p1Score}</div>
            <div className="text-[10px] text-[#9B9CAA]">/ 1,000 Pts</div>
          </div>

          <div className="border-x border-[#2A2C35]">
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Opponent</div>
            <div className="text-2xl font-black text-[#A78BFA] mt-0.5">{p2Score}</div>
            <div className="text-[10px] text-[#9B9CAA]">Rohan V.</div>
          </div>

          <div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Profile XP</div>
            <div className="text-2xl font-black text-[#F1F2F4] mt-0.5">+{xpEarned}</div>
            <div className="text-[10px] text-[#B6F36A]">Bounded Award</div>
          </div>
        </div>

        {/* Action CTAs */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/arena/create?subject=accounting"
            className="flex-1 py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(182,243,106,0.3)]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Rematch / New Battle</span>
          </Link>
          <Link
            href="/arena"
            className="flex-1 py-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#F1F2F4] text-xs font-semibold text-[#F1F2F4] transition-colors flex items-center justify-center gap-2"
          >
            <Swords className="w-4 h-4 text-[#A78BFA]" />
            <span>Back to Arena Lobby</span>
          </Link>
        </div>
      </div>

      {/* Detailed Question Review Breakdown */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#F1F2F4]">10-Question Detailed Breakdown</span>
          <span className="text-[#9B9CAA]">Verified Review Rationale</span>
        </div>

        <div className="space-y-3">
          {DEMO_ACCOUNTING_QUESTIONS.map((q, idx) => (
            <div
              key={q.id}
              className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-xs space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#F1F2F4]">
                  Q{idx + 1}: {q.question_text}
                </span>
                <span className="text-[10px] text-[#4ADE80] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 shrink-0">
                  +100 Pts
                </span>
              </div>
              <div className="text-[11px] text-[#4ADE80]">
                ✓ Correct Answer: {q.options[q.correct_answer]}
              </div>
              <p className="text-[11px] text-[#9B9CAA] leading-relaxed">
                {q.explanation}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function BattleResultsPage({ params }: PageProps) {
  const { roomId } = use(params);

  return (
    <PageShell>
      <Suspense fallback={<div className="p-12 text-center text-xs text-[#9B9CAA]">Loading match results...</div>}>
        <BattleResultsContent roomId={roomId} />
      </Suspense>
    </PageShell>
  );
}
