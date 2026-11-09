'use client';

import React, { useState } from 'react';
import {
  Brain,
  Sparkles,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Plus,
  RefreshCw,
  Search,
  Filter,
} from 'lucide-react';
import { DEMO_ACCOUNTING_QUESTIONS, DEMO_SUBJECTS } from '@/lib/demo-data';
import { Difficulty, Question } from '@/types';

export default function AdminQuestionsPage() {
  const [questions, setQuestions] = useState<Question[]>(DEMO_ACCOUNTING_QUESTIONS);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState('accounting');
  const [targetTopic, setTargetTopic] = useState('Journal Entries');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [count, setCount] = useState(5);
  const [sourceText, setSourceText] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGenerating(true);
    setGenerationError(null);

    // Call API route or Gemini service
    try {
      const res = await fetch('/api/admin/questions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: selectedSubject,
          topicName: targetTopic,
          difficulty,
          count,
          sourceText: sourceText.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        setGenerationError(data.error || 'Gemini generation returned an error.');
      } else if (data.questions) {
        // Prepend generated drafts
        const newDrafts: Question[] = data.questions.map((q: any, i: number) => ({
          id: `ai-${Date.now()}-${i}`,
          subject_id: '11111111-0000-0000-0000-000000000001',
          topic_id: null,
          question_text: q.question_text,
          options: q.options,
          correct_answer: q.correct_answer,
          explanation: q.explanation,
          difficulty: q.difficulty,
          source_type: 'ai_generated',
          source_reference: sourceText ? 'Admin provided excerpt' : 'Syllabus aligned',
          ai_model: 'gemini-2.0-flash',
          status: 'review',
          review_notes: 'Newly generated draft',
          reviewed_by: null,
          created_by: 'admin',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        setQuestions([...newDrafts, ...questions]);
      }
    } catch {
      setGenerationError(
        'GEMINI_API_KEY is not set or network failed. Provide your GEMINI_API_KEY in .env.local to generate live questions with Google AI Studio.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApprove = (id: string) => {
    setQuestions(
      questions.map((q) => (q.id === id ? { ...q, status: 'approved' } : q))
    );
  };

  const handleReject = (id: string) => {
    setQuestions(
      questions.map((q) => (q.id === id ? { ...q, status: 'rejected' } : q))
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="text-xs font-bold text-[#FF826C] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Brain className="w-3.5 h-3.5" />
          <span>Authoritative Question Repository</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          AI Question Generator & Bank
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Generate syllabus-aligned MCQs using Gemini 2.0 Flash, inspect explanations, and approve them for live 1v1 battles and quizzes.
        </p>
      </div>

      {/* AI Generation Form Card */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#F1F2F4]">
            <Sparkles className="w-4 h-4 text-[#B6F36A]" />
            <span>Generate New Questions with Gemini</span>
          </div>
          <span className="text-[10px] text-[#A78BFA] font-mono px-2 py-0.5 rounded bg-[#A78BFA]/10 border border-[#A78BFA]/20">
            Model: gemini-2.0-flash
          </span>
        </div>

        {generationError && (
          <div className="p-4 rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 text-xs text-[#F87171] flex items-start gap-3 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">AI Generation Notice:</div>
              {generationError}
            </div>
          </div>
        )}

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Subject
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
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Topic Focus
              </label>
              <input
                type="text"
                value={targetTopic}
                onChange={(e) => setTargetTopic(e.target.value)}
                placeholder="e.g. Journal Entries"
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Target Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none capitalize"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Draft Count
              </label>
              <select
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              >
                <option value={3}>3 Questions</option>
                <option value={5}>5 Questions</option>
                <option value={10}>10 Questions</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
              Source Text / Course Notes Excerpt (Optional - for strict grounding)
            </label>
            <textarea
              rows={2}
              placeholder="Paste relevant textbook paragraph or professor lecture slide note..."
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isGenerating}
              className="px-5 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 shadow-[0_0_15px_rgba(182,243,106,0.3)] disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Generating via Gemini...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate AI Questions</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Question Bank Management Table */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#F1F2F4]">
            Question Bank ({questions.length} Items)
          </h2>
          <span className="text-xs text-[#9B9CAA]">
            Approved questions are automatically eligible for Battle Arena match generation.
          </span>
        </div>

        <div className="space-y-3">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3"
            >
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[#9B9CAA]">#{idx + 1}</span>
                  <span className="font-bold text-[10px] px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                    {q.difficulty.toUpperCase()}
                  </span>
                  <span className="text-[10px] text-[#9B9CAA]">Source: {q.source_type}</span>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    q.status === 'approved'
                      ? 'bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30'
                      : q.status === 'rejected'
                      ? 'bg-[#F87171]/15 text-[#F87171]'
                      : 'bg-[#FBBF24]/15 text-[#FBBF24]'
                  }`}
                >
                  {q.status.toUpperCase()}
                </span>
              </div>

              <div className="text-sm font-bold text-[#F1F2F4] leading-relaxed">
                {q.question_text}
              </div>

              {/* 4 choices */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {q.options.map((opt, oIdx) => (
                  <div
                    key={oIdx}
                    className={`p-2.5 rounded-lg border flex items-center gap-2 text-xs ${
                      oIdx === q.correct_answer
                        ? 'bg-[#4ADE80]/10 border-[#4ADE80]/40 text-[#4ADE80] font-semibold'
                        : 'bg-[#111218] border-[#2A2C35] text-[#9B9CAA]'
                    }`}
                  >
                    <span className="font-mono font-bold">{['A', 'B', 'C', 'D'][oIdx]}.</span>
                    <span>{opt}</span>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-[#9B9CAA] bg-[#111218] p-3 rounded-lg border border-[#2A2C35] leading-relaxed">
                <span className="font-semibold text-[#F1F2F4]">Explanation: </span>
                {q.explanation}
              </p>

              {/* Review Buttons */}
              <div className="pt-2 flex justify-end gap-2 border-t border-[#2A2C35]">
                {q.status !== 'approved' && (
                  <button
                    onClick={() => handleApprove(q.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#4ADE80] text-black font-bold text-xs hover:bg-[#4ADE80]/90 transition-colors flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve for Arena</span>
                  </button>
                )}
                {q.status !== 'rejected' && (
                  <button
                    onClick={() => handleReject(q.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] text-[#F87171] hover:bg-[#F87171]/10 text-xs font-semibold transition-colors"
                  >
                    Reject
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

