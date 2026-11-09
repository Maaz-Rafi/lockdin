'use client';

import React, { useState, use } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Archive,
  Sparkles,
  Swords,
  LifeBuoy,
  ArrowLeft,
  ArrowRight,
  Clock,
  Download,
  Copy,
  Check,
  FileText,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import {
  DEMO_SUBJECTS,
  DEMO_PROMPTS,
  DEMO_RESCUE_KIT,
  DEMO_ACCOUNTING_QUESTIONS,
} from '@/lib/demo-data';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default function SubjectDetailPage({ params }: PageProps) {
  const { slug } = use(params);
  const subject = DEMO_SUBJECTS.find((s) => s.slug === slug);

  if (!subject) {
    notFound();
  }

  const [activeTab, setActiveTab] = useState<'syllabus' | 'vault' | 'prompts' | 'quiz'>('syllabus');
  const [completedTopics, setCompletedTopics] = useState<Record<string, boolean>>({
    '33333333-0000-0000-0000-000000000001': true, // Journal entries initially checked
  });
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);

  const toggleTopic = (id: string) => {
    setCompletedTopics((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const copyPrompt = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedPromptId(id);
    setTimeout(() => setCopiedPromptId(null), 2000);
  };

  const relatedPrompts = DEMO_PROMPTS.filter((p) => p.subject_id === subject.id);

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Breadcrumb & Navigation */}
        <div className="flex items-center gap-2 text-xs text-[#9B9CAA]">
          <Link href="/subjects" className="hover:text-[#F1F2F4] flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Subjects</span>
          </Link>
          <span>/</span>
          <span className="text-[#F1F2F4] font-semibold">{subject.name}</span>
        </div>

        {/* Subject Header Banner */}
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#1D1F26] to-[#252832] border border-[#2A2C35] flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                {subject.code}
              </span>
              <span className="text-xs text-[#9B9CAA]">Semester {subject.semester}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              {subject.name}
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-2 max-w-2xl leading-relaxed">
              {subject.description}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0">
            <Link
              href={`/arena/create?subject=${subject.slug}`}
              className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(182,243,106,0.2)]"
            >
              <Swords className="w-4 h-4" />
              <span>Start 1v1 Battle</span>
            </Link>
            <Link
              href="/rescue-kit"
              className="px-4 py-2.5 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#FF826C] text-xs font-semibold text-[#F1F2F4] hover:text-[#FF826C] transition-colors flex items-center justify-center gap-2"
            >
              <LifeBuoy className="w-4 h-4 text-[#FF826C]" />
              <span>Rescue Pack</span>
            </Link>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-[#2A2C35] pb-2 overflow-x-auto text-xs font-semibold">
          <button
            onClick={() => setActiveTab('syllabus')}
            className={`px-3 py-2 rounded-lg transition-all ${
              activeTab === 'syllabus'
                ? 'bg-[#1D1F26] text-[#B6F36A] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            Syllabus & Topics ({subject.units?.length || 2} Units)
          </button>
          <button
            onClick={() => setActiveTab('vault')}
            className={`px-3 py-2 rounded-lg transition-all ${
              activeTab === 'vault'
                ? 'bg-[#1D1F26] text-[#A78BFA] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            Notes & Materials (3)
          </button>
          <button
            onClick={() => setActiveTab('prompts')}
            className={`px-3 py-2 rounded-lg transition-all ${
              activeTab === 'prompts'
                ? 'bg-[#1D1F26] text-[#B6F36A] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            AI Study Companion
          </button>
          <button
            onClick={() => setActiveTab('quiz')}
            className={`px-3 py-2 rounded-lg transition-all ${
              activeTab === 'quiz'
                ? 'bg-[#1D1F26] text-[#FF826C] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            Practice Quiz & Arena
          </button>
        </div>

        {/* Tab 1: Syllabus & Interactive Topic Checkboxes */}
        {activeTab === 'syllabus' && (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] flex items-center justify-between text-xs">
              <span className="text-[#9B9CAA]">
                Check topics as you revise them to update your personal mastery dashboard.
              </span>
              <span className="font-bold text-[#B6F36A]">
                {Object.values(completedTopics).filter(Boolean).length} Topics Completed
              </span>
            </div>

            <div className="space-y-4">
              {subject.units?.map((unit) => (
                <div
                  key={unit.id}
                  className="rounded-2xl bg-[#1D1F26] border border-[#2A2C35] p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-bold text-[#A78BFA] uppercase tracking-wider">
                        Unit {unit.unit_number}
                      </div>
                      <h2 className="text-base font-bold text-[#F1F2F4]">{unit.name}</h2>
                      {unit.description && (
                        <p className="text-xs text-[#9B9CAA] mt-0.5">{unit.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-[#2A2C35] border-t border-[#2A2C35] pt-2">
                    {unit.topics?.map((topic) => {
                      const isDone = Boolean(completedTopics[topic.id]);
                      return (
                        <div
                          key={topic.id}
                          className="py-3 flex items-center justify-between gap-4 group"
                        >
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => toggleTopic(topic.id)}
                              className="text-[#9B9CAA] hover:text-[#B6F36A] transition-colors focus:outline-none"
                              aria-label={`Mark ${topic.name} as ${isDone ? 'incomplete' : 'completed'}`}
                            >
                              {isDone ? (
                                <CheckCircle2 className="w-5 h-5 text-[#B6F36A] fill-[#B6F36A]/20" />
                              ) : (
                                <Circle className="w-5 h-5 group-hover:text-[#B6F36A]" />
                              )}
                            </button>
                            <div>
                              <div
                                className={`text-xs font-semibold ${
                                  isDone ? 'line-through text-[#9B9CAA]' : 'text-[#F1F2F4]'
                                }`}
                              >
                                {topic.name}
                              </div>
                              {topic.description && (
                                <div className="text-[11px] text-[#9B9CAA]">
                                  {topic.description}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Link
                              href={`/arena/create?subject=${subject.slug}&topic=${encodeURIComponent(topic.name)}`}
                              className="px-2.5 py-1 rounded-md bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-[10px] font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1 transition-colors"
                            >
                              <Swords className="w-3 h-3 text-[#B6F36A]" />
                              <span>Duel Topic</span>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 2: The Notes Vault for this Subject */}
        {activeTab === 'vault' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-xs text-[#9B9CAA] flex justify-between items-center">
              <span>All documents hosted in private Supabase storage with authorized signed URLs.</span>
              <Link href="/vault" className="text-[#A78BFA] font-bold hover:underline">
                Open Main Vault →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#A78BFA]/20 text-[#A78BFA]">
                    PROFESSOR PPT
                  </span>
                  <span className="text-[10px] text-[#9B9CAA]">4.2 MB</span>
                </div>
                <div className="font-bold text-xs text-[#F1F2F4]">
                  Unit 1 — Dual Aspect Principle & Journalizing Rules.pdf
                </div>
                <p className="text-[11px] text-[#9B9CAA]">
                  Authorized lecture slides curated by TAPMI Department of Accounting & Finance.
                </p>
                <div className="pt-2 flex items-center justify-between">
                  <span className="text-[10px] text-[#9B9CAA]">Verified Course Material</span>
                  <button
                    onClick={() => alert('Authorized demo download verified for enrolled TAPMI student.')}
                    className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#B6F36A]/20 text-[#B6F36A]">
                    FORMULA SHEET
                  </span>
                  <span className="text-[10px] text-[#9B9CAA]">1.1 MB</span>
                </div>
                <div className="font-bold text-xs text-[#F1F2F4]">
                  Mid-Term Quick Reference — Depreciation & Provisions.pdf
                </div>
                <p className="text-[11px] text-[#9B9CAA]">
                  Comparative Straight Line vs Written Down Value calculations with sample schedules.
                </p>
                <div className="pt-2 flex items-center justify-between">
                  <span className="text-[10px] text-[#9B9CAA]">Formula Quick-Card</span>
                  <button
                    onClick={() => alert('Authorized demo download verified for enrolled TAPMI student.')}
                    className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: AI Study Companion */}
        {activeTab === 'prompts' && (
          <div className="space-y-4">
            <div className="p-6 rounded-2xl bg-gradient-to-r from-[#1D1F26] to-[#252832] border border-[#2A2C35] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#B6F36A] uppercase tracking-wider mb-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>NotebookLM-Style Grounded Assistant</span>
                </div>
                <h3 className="text-base font-extrabold text-[#F1F2F4]">
                  Study {subject.name} with AI Study Companion
                </h3>
                <p className="text-xs text-[#9B9CAA] mt-1 max-w-xl">
                  Ground Gemini 2.0 Flash directly in this subject&apos;s verified lecture notes, formula sheets, and past papers.
                </p>
              </div>

              <Link
                href={`/study-companion?subject=${subject.slug}`}
                className="px-4 py-2.5 rounded-xl bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-xs font-bold transition-all shadow-[0_0_15px_rgba(182,243,106,0.3)] flex items-center justify-center gap-2 shrink-0"
              >
                <span>Launch with {subject.code} Sources</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-xs text-[#9B9CAA] flex items-center justify-between">
              <span>Looking for pre-compiled study frameworks? You can also explore curated study prompts:</span>
            </div>

            <div className="space-y-3">
              {relatedPrompts.map((prompt) => (
                <div
                  key={prompt.id}
                  className="p-5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#B6F36A]/15 text-[#B6F36A] border border-[#B6F36A]/30 uppercase">
                      {prompt.category.replace('_', ' ')}
                    </span>
                    <Link
                      href={`/study-companion?subject=${subject.slug}`}
                      className="text-[11px] text-[#A78BFA] hover:underline font-semibold flex items-center gap-1"
                    >
                      <span>Study in Companion</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <h3 className="text-sm font-bold text-[#F1F2F4]">{prompt.title}</h3>
                  <div className="p-3 rounded-lg bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] font-mono leading-relaxed select-all">
                    {prompt.content}
                  </div>
                  <div className="flex justify-between items-center pt-1">
                    <span className="text-[10px] text-[#9B9CAA]">Integrated with TAPMI Notes Vault</span>
                    <Link
                      href={`/study-companion?subject=${subject.slug}`}
                      className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1.5 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#B6F36A]" />
                      <span>Ask AI with Sources</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Practice Quiz & Arena Launch */}
        {activeTab === 'quiz' && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#F1F2F4]">Accounting 1v1 Battle Arena</h3>
                <p className="text-xs text-[#9B9CAA] mt-1 max-w-lg">
                  Ready to test your speed on Journal Entries? Challenge another TAPMI student to a live, synchronized 10-question sprint.
                </p>
              </div>
              <Link
                href={`/arena/create?subject=${subject.slug}`}
                className="px-5 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shrink-0 shadow-[0_0_15px_rgba(182,243,106,0.3)]"
              >
                <Swords className="w-4 h-4" />
                <span>Create Battle Room</span>
              </Link>
            </div>

            <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#F1F2F4]">Solo Topic Practice Quiz</h3>
                <p className="text-xs text-[#9B9CAA] mt-1 max-w-lg">
                  Prefer solo study? Take a 5 or 10-question self-paced quiz with instant feedback and comprehensive explanations.
                </p>
              </div>
              <Link
                href={`/quiz?subject=${subject.slug}`}
                className="px-5 py-2.5 rounded-xl bg-[#A78BFA] text-black font-bold text-xs hover:bg-[#A78BFA]/90 transition-all flex items-center justify-center gap-2 shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>Start Solo Practice</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

