'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Swords,
  ArrowLeft,
  Sparkles,
  Clock,
  ShieldCheck,
  Share2,
  Copy,
  Check,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_SUBJECTS } from '@/lib/demo-data';
import { Difficulty } from '@/types';
import { generateCode } from '@/lib/utils';

function CreateBattleRoomForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [subjectSlug, setSubjectSlug] = useState(searchParams.get('subject') || 'accounting');
  const [topic, setTopic] = useState(searchParams.get('topic') || 'Journal Entries');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [timer, setTimer] = useState<number>(30);
  const [isCreating, setIsCreating] = useState(false);
  const [createdRoomCode, setCreatedRoomCode] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);

    const code = generateCode(6);
    setTimeout(() => {
      setIsCreating(false);
      setCreatedRoomCode(code);
    }, 400);
  };

  const handleEnterLobby = () => {
    if (createdRoomCode) {
      router.push(`/arena/${createdRoomCode}`);
    }
  };

  const copyInvite = () => {
    if (typeof window !== 'undefined' && createdRoomCode) {
      const url = `${window.location.origin}/arena/${createdRoomCode}`;
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-[#9B9CAA]">
        <Link href="/arena" className="hover:text-[#F1F2F4] flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Battle Lobby</span>
        </Link>
        <span>/</span>
        <span className="text-[#F1F2F4] font-semibold">Create Room</span>
      </div>

      <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B6F36A] uppercase mb-1">
            <Swords className="w-3.5 h-3.5" />
            <span>1v1 Match Configuration</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#F1F2F4]">
            Create Private Battle Room
          </h1>
          <p className="text-xs text-[#9B9CAA]">
            Set the subject, question count, and timer. Send the invite code to your classmate.
          </p>
        </div>

        {!createdRoomCode ? (
          <form onSubmit={handleCreate} className="space-y-5">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Subject
              </label>
              <select
                value={subjectSlug}
                onChange={(e) => setSubjectSlug(e.target.value)}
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
                Topic Focus
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Journal Entries"
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none capitalize"
                >
                  <option value="easy">Easy (Fundamentals)</option>
                  <option value="medium">Medium (Standard TAPMI Exam)</option>
                  <option value="hard">Hard (Advanced Adjustments)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                  Question Count
                </label>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                >
                  <option value={5}>5 Questions (500 pts)</option>
                  <option value={10}>10 Questions (1,000 pts) — Official</option>
                  <option value={15}>15 Questions (1,500 pts)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Timer per Question
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[20, 30, 45].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTimer(t)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                      timer === t
                        ? 'bg-[#B6F36A] text-black shadow-sm'
                        : 'bg-[#111218] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#F1F2F4]'
                    }`}
                  >
                    {t} Seconds
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#111218] border border-[#2A2C35] text-[11px] text-[#9B9CAA] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[#F1F2F4]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#B6F36A]" />
                <span>Authoritative Match Rules</span>
              </div>
              <div>• Both players receive identical questions in synchronized sequence.</div>
              <div>• Server clocks prevent answering after the {timer}s mark.</div>
              <div>• Correct answers are never revealed to clients before the reveal step.</div>
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="w-full py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(182,243,106,0.3)] disabled:opacity-50"
            >
              <Swords className="w-4 h-4" />
              <span>{isCreating ? 'Creating Room...' : 'Create Private Room'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-5 animate-in fade-in duration-300">
            <div className="p-6 rounded-2xl bg-[#111218] border border-[#B6F36A]/40 text-center space-y-3">
              <div className="text-xs text-[#9B9CAA] uppercase font-bold tracking-wider">
                Private Room Code
              </div>
              <div className="text-3xl font-black font-mono text-[#B6F36A] tracking-widest select-all">
                {createdRoomCode}
              </div>
              <p className="text-xs text-[#9B9CAA]">
                Share this 6-character code with your opponent to join.
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={copyInvite}
                className="w-full py-2.5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center justify-center gap-2 transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-[#B6F36A]" />
                    <span>Copied Shareable Link!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Full Invitation Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleEnterLobby}
                className="w-full py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(182,243,106,0.3)]"
              >
                <span>Enter Match Lobby</span>
                <ArrowLeft className="w-4 h-4 rotate-180" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CreateBattleRoomPage() {
  return (
    <PageShell>
      <Suspense fallback={<div className="p-12 text-center text-xs text-[#9B9CAA]">Loading match settings...</div>}>
        <CreateBattleRoomForm />
      </Suspense>
    </PageShell>
  );
}
