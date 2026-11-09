'use client';

import React, { useState } from 'react';
import {
  Trophy,
  Sparkles,
  AlertCircle,
  Send,
  CheckCircle2,
  ThumbsUp,
  UserCheck,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_TOPPERS_ADVICE, DEMO_SUBJECTS } from '@/lib/demo-data';

export default function ToppersPage() {
  const [adviceList, setAdviceList] = useState(DEMO_TOPPERS_ADVICE);
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Form states
  const [subjectSlug, setSubjectSlug] = useState('accounting');
  const [pseudonym, setPseudonym] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !content) return;

    // Simulate submission to admin moderation workflow
    setSubmitted(true);
    setTimeout(() => {
      setIsSubmitOpen(false);
      setSubmitted(false);
      setTitle('');
      setContent('');
      setPseudonym('');
    }, 1500);
  };

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#FBBF24] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" />
              <span>Senior Academic Insights</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              Topper&apos;s Corner
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
              Field-tested strategies, note-taking frameworks, and exam day habits from TAPMI BBA seniors.
            </p>
          </div>

          <button
            onClick={() => setIsSubmitOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#FBBF24] text-black font-bold text-xs hover:bg-[#FBBF24]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Submit Senior Advice</span>
          </button>
        </div>

        {/* Disclaimer */}
        <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-[#FBBF24] shrink-0" />
          <span>
            Advice entries are curated by student peers and approved by moderators. Priority topics reflect preparation advice, not official TAPMI examination predictions.
          </span>
        </div>

        {/* Advice Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {adviceList.map((entry) => (
            <div
              key={entry.id}
              className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-[#FBBF24]/20 border border-[#FBBF24]/40 flex items-center justify-center font-bold text-xs text-[#FBBF24]">
                      {entry.contributor_name[0]}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#F1F2F4]">
                        {entry.contributor_name} ({entry.contributor_pseudonym})
                      </div>
                      <div className="text-[10px] text-[#9B9CAA]">{entry.contributor_batch}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#B6F36A]/15 text-[#B6F36A] border border-[#B6F36A]/30 uppercase">
                    {entry.advice_type}
                  </span>
                </div>

                <h3 className="text-base font-bold text-[#F1F2F4] mb-2 leading-snug">
                  {entry.title}
                </h3>
                <p className="text-xs text-[#9B9CAA] leading-relaxed whitespace-pre-line">
                  {entry.content}
                </p>
              </div>

              <div className="pt-3 border-t border-[#2A2C35] flex items-center justify-between text-xs text-[#9B9CAA]">
                <div className="flex items-center gap-1.5 text-[11px] text-[#4ADE80]">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Approved Senior Submission</span>
                </div>
                <button
                  onClick={() => alert('Marked helpful! Thank you for supporting peer insights.')}
                  className="px-2.5 py-1 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] hover:text-[#B6F36A] transition-colors flex items-center gap-1 text-[11px]"
                >
                  <ThumbsUp className="w-3 h-3" />
                  <span>Helpful (18)</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Submission Modal */}
        {isSubmitOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#1D1F26] border border-[#2A2C35] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
                <h3 className="font-bold text-sm text-[#F1F2F4]">Contribute Senior Advice</h3>
                <button
                  onClick={() => setIsSubmitOpen(false)}
                  className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4]"
                >
                  Close ✕
                </button>
              </div>

              {submitted ? (
                <div className="p-6 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-[#4ADE80] mx-auto" />
                  <div className="font-bold text-sm text-[#F1F2F4]">Submitted for Moderation!</div>
                  <p className="text-xs text-[#9B9CAA]">
                    Your advice will appear on the Topper&apos;s Corner once reviewed by an administrator.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3">
                  <div>
                    <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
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
                    <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                      Chosen Pseudonym / Pen Name (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. LedgerQueen, MathWhiz"
                      value={pseudonym}
                      onChange={(e) => setPseudonym(e.target.value)}
                      className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                      Advice Title
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. The 3 adjustment rules that saved my Financial Accounting grade"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                      Your Advice & Preparation Breakdown
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Write practical, actionable advice. Avoid generic tips like 'study hard'."
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      required
                      className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-3 border-t border-[#2A2C35]">
                    <button
                      type="button"
                      onClick={() => setIsSubmitOpen(false)}
                      className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs font-semibold text-[#9B9CAA]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#FBBF24] text-black text-xs font-bold flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit for Review</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

