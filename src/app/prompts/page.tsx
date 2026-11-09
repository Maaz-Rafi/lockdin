'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  Search,
  ExternalLink,
  Bookmark,
  Filter,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_PROMPTS } from '@/lib/demo-data';
import { PROMPT_CATEGORIES } from '@/lib/constants';

export default function PromptsPage() {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState<Record<string, boolean>>({});

  const copyPrompt = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleBookmark = (id: string) => {
    setBookmarked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filtered = DEMO_PROMPTS.filter((p) => {
    const matchesSearch =
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.content.toLowerCase().includes(search.toLowerCase()) ||
      p.tags.some((t) => t.toLowerCase().includes(search.toLowerCase()));
    const matchesCat = selectedCategory === 'all' || p.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Study Companion</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            AI Prompt Lab
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Carefully engineered prompts for Gemini, NotebookLM, and ChatGPT. Zero hallucination frameworks tailored for BBA exams.
          </p>
        </div>

        {/* Quick Tool Links */}
        <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-[#9B9CAA]">Quick launch your preferred AI tool:</span>
          <div className="flex items-center gap-2">
            <a
              href="https://notebooklm.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1 font-semibold transition-colors"
            >
              <span>NotebookLM</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://gemini.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-[#F1F2F4] hover:text-[#A78BFA] flex items-center gap-1 font-semibold transition-colors"
            >
              <span>Google Gemini</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://chatgpt.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#4ADE80] text-[#F1F2F4] hover:text-[#4ADE80] flex items-center gap-1 font-semibold transition-colors"
            >
              <span>ChatGPT</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Category Pills & Search */}
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9B9CAA]" />
            <input
              type="text"
              placeholder="Filter prompts by title, topic, or keyword..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                selectedCategory === 'all'
                  ? 'bg-[#B6F36A] text-black shadow-sm'
                  : 'bg-[#1D1F26] text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              All Prompts ({DEMO_PROMPTS.length})
            </button>
            {PROMPT_CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                onClick={() => setSelectedCategory(cat.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 flex items-center gap-1.5 ${
                  selectedCategory === cat.value
                    ? 'bg-[#B6F36A] text-black font-bold shadow-sm'
                    : 'bg-[#1D1F26] text-[#9B9CAA] hover:text-[#F1F2F4]'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Prompts Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((prompt) => (
            <div
              key={prompt.id}
              className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col justify-between space-y-4 group"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#B6F36A]/15 text-[#B6F36A] border border-[#B6F36A]/30 uppercase">
                    {prompt.category.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#9B9CAA]">{prompt.target_tool}</span>
                    <button
                      onClick={() => toggleBookmark(prompt.id)}
                      className="text-[#9B9CAA] hover:text-[#B6F36A] transition-colors p-1"
                      aria-label="Bookmark prompt"
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${bookmarked[prompt.id] ? 'fill-[#B6F36A] text-[#B6F36A]' : ''}`}
                      />
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-[#F1F2F4] mb-2">{prompt.title}</h3>

                <div className="p-3.5 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] font-mono leading-relaxed select-all">
                  {prompt.content}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between">
                <div className="flex flex-wrap gap-1">
                  {prompt.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#111218] text-[#9B9CAA] border border-[#2A2C35]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                <button
                  onClick={() => copyPrompt(prompt.id, prompt.content)}
                  className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] hover:text-[#B6F36A] flex items-center gap-1.5 transition-all shadow-sm"
                >
                  {copiedId === prompt.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#B6F36A]" />
                      <span className="text-[#B6F36A]">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full py-16 text-center text-xs text-[#9B9CAA]">
              No prompts found matching your search.
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

