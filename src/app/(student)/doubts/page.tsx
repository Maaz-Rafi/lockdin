'use client';

import React, { useState } from 'react';
import {
  MessageCircleQuestion,
  Search,
  Plus,
  ThumbsUp,
  CheckCircle2,
  Clock,
  Filter,
  MessageSquare,
  Tag,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_SUBJECTS } from '@/lib/demo-data';

interface DoubtItem {
  id: string;
  subject: string;
  title: string;
  content: string;
  authorNickname: string;
  createdAt: string;
  votes: number;
  answersCount: number;
  isResolved: boolean;
  tags: string[];
  acceptedAnswer?: {
    author: string;
    content: string;
  };
}

const INITIAL_DOUBTS: DoubtItem[] = [
  {
    id: 'd1',
    subject: 'Financial Accounting',
    title: 'Why is Machinery installation wage capitalized instead of charged to Wage Expense?',
    content: 'In problem 4 of Unit 1, Rs 5,000 paid to laborers for installing a new lathe machine was debited to Machinery A/c. Why does this not violate the revenue expense matching rule?',
    authorNickname: 'Rahul_BBA26',
    createdAt: '2 hours ago',
    votes: 14,
    answersCount: 2,
    isResolved: true,
    tags: ['accounting', 'capital-expenditure', 'unit-1'],
    acceptedAnswer: {
      author: 'Sneha_Topper',
      content: 'Under standard accounting guidelines, all direct costs necessary to bring a capital asset to its working condition for intended use must be capitalized into the asset cost.',
    },
  },
  {
    id: 'd2',
    subject: 'Business Mathematics & Statistics',
    title: 'How to choose between first derivative and second derivative test for cost minimization?',
    content: 'When finding the minimum point of quadratic cost curves C(x) = ax^2 + bx + c, when do we stop at C\'(x) = 0 vs checking C\'\'(x) > 0?',
    authorNickname: 'Pooja_Math',
    createdAt: '5 hours ago',
    votes: 8,
    answersCount: 1,
    isResolved: false,
    tags: ['calculus', 'optimization'],
  },
];

export default function DoubtsPage() {
  const [doubts, setDoubts] = useState<DoubtItem[]>(INITIAL_DOUBTS);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'resolved'>('all');
  const [isAskModalOpen, setIsAskModalOpen] = useState(false);

  // New doubt form state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newSubject, setNewSubject] = useState('Financial Accounting');
  const [newTags, setNewTags] = useState('accounting, exam-prep');

  const handleCreateDoubt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;

    const newEntry: DoubtItem = {
      id: `d-${Date.now()}`,
      subject: newSubject,
      title: newTitle,
      content: newContent,
      authorNickname: 'You (Adi)',
      createdAt: 'Just now',
      votes: 1,
      answersCount: 0,
      isResolved: false,
      tags: newTags.split(',').map((t) => t.trim()),
    };

    setDoubts([newEntry, ...doubts]);
    setIsAskModalOpen(false);
    setNewTitle('');
    setNewContent('');
  };

  const handleVote = (id: string) => {
    setDoubts(
      doubts.map((d) => (d.id === id ? { ...d, votes: d.votes + 1 } : d))
    );
  };

  const filtered = doubts.filter((d) => {
    const matchesSearch =
      d.title.toLowerCase().includes(search.toLowerCase()) ||
      d.content.toLowerCase().includes(search.toLowerCase());
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'resolved' && d.isResolved) ||
      (filterStatus === 'open' && !d.isResolved);
    return matchesSearch && matchesStatus;
  });

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <MessageCircleQuestion className="w-3.5 h-3.5" />
              <span>Academic Q&A Forum</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              Doubt Drop
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
              Ask tough syllabus questions, earn contribution XP by helping peers, and mark verified solutions.
            </p>
          </div>

          <button
            onClick={() => setIsAskModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-[0_0_15px_rgba(182,243,106,0.25)]"
          >
            <Plus className="w-4 h-4" />
            <span>Drop a Doubt</span>
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9B9CAA]" />
            <input
              type="text"
              placeholder="Search doubts by concept or tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-auto p-1 rounded-xl bg-[#1D1F26] border border-[#2A2C35]">
            <button
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterStatus === 'all'
                  ? 'bg-[#B6F36A] text-black'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilterStatus('open')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterStatus === 'open'
                  ? 'bg-[#B6F36A] text-black'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              Unanswered
            </button>
            <button
              onClick={() => setFilterStatus('resolved')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filterStatus === 'resolved'
                  ? 'bg-[#B6F36A] text-black'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              Resolved
            </button>
          </div>
        </div>

        {/* Doubts List */}
        <div className="space-y-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-5 sm:p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                      {item.subject}
                    </span>
                    {item.isResolved && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Resolved
                      </span>
                    )}
                    <span className="text-[10px] text-[#9B9CAA]">
                      Asked by {item.authorNickname} • {item.createdAt}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#F1F2F4] leading-snug">{item.title}</h3>
                </div>

                <button
                  onClick={() => handleVote(item.id)}
                  className="flex flex-col items-center justify-center p-2 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] shrink-0 transition-colors"
                >
                  <ThumbsUp className="w-3.5 h-3.5 text-[#B6F36A] mb-0.5" />
                  <span>{item.votes}</span>
                </button>
              </div>

              <p className="text-xs text-[#9B9CAA] leading-relaxed whitespace-pre-line">
                {item.content}
              </p>

              {/* Accepted Answer Box if resolved */}
              {item.acceptedAnswer && (
                <div className="p-4 rounded-xl bg-[#111218] border border-[#4ADE80]/30 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#4ADE80]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Accepted Solution by {item.acceptedAnswer.author}</span>
                  </div>
                  <p className="text-xs text-[#F1F2F4] leading-relaxed">
                    {item.acceptedAnswer.content}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-[#2A2C35] flex items-center justify-between text-xs">
                <div className="flex flex-wrap gap-1">
                  {item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#111218] text-[#9B9CAA] border border-[#2A2C35]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-[#9B9CAA]">
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{item.answersCount} Answers</span>
                </div>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="py-16 text-center text-xs text-[#9B9CAA]">
              No doubts found matching the filter.
            </div>
          )}
        </div>

        {/* Drop Doubt Modal */}
        {isAskModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#1D1F26] border border-[#2A2C35] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#2A2C35]">
                <h3 className="font-bold text-sm text-[#F1F2F4]">Ask a Question in Doubt Drop</h3>
                <button
                  onClick={() => setIsAskModalOpen(false)}
                  className="text-xs text-[#9B9CAA] hover:text-[#F1F2F4]"
                >
                  Close ✕
                </button>
              </div>

              <form onSubmit={handleCreateDoubt} className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                    Subject
                  </label>
                  <select
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                  >
                    {DEMO_SUBJECTS.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                    Question Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Why is Prepaid Insurance credited upon adjustment?"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                    className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                    Explain your doubt and what you already tried
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Provide specific numbers, problem references, or formulas."
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    required
                    className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    placeholder="accounting, unit-1, adjustments"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-[#2A2C35]">
                  <button
                    type="button"
                    onClick={() => setIsAskModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs font-semibold text-[#9B9CAA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black text-xs font-bold"
                  >
                    Post Question
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

