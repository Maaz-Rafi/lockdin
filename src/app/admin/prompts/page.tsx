'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { DEMO_PROMPTS } from '@/lib/demo-data';
import { PromptTemplate } from '@/types';

export default function AdminPromptsPage() {
  const [prompts, setPrompts] = useState<PromptTemplate[]>(DEMO_PROMPTS);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('explanation');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const newPrompt: PromptTemplate = {
      id: `p-${Date.now()}`,
      subject_id: '11111111-0000-0000-0000-000000000001',
      topic_id: null,
      title,
      content,
      category: category as any,
      target_tool: 'NotebookLM / Gemini',
      tags: ['study-prompt'],
      is_featured: false,
      status: 'published',
      created_by: 'admin',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setPrompts([newPrompt, ...prompts]);
    setIsAddOpen(false);
    setTitle('');
    setContent('');
  };

  const handleDelete = (id: string) => {
    setPrompts(prompts.filter((p) => p.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Prompts Administration</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Prompt Template Management
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Author and publish syllabus-grounded prompts for Gemini Notebook, Claude, and ChatGPT.
          </p>
        </div>

        <button
          onClick={() => setIsAddOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-2 self-start sm:self-auto shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Add Study Prompt</span>
        </button>
      </div>

      {isAddOpen && (
        <form onSubmit={handleAdd} className="p-6 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/40 space-y-4 shadow-xl">
          <h2 className="text-sm font-bold text-[#F1F2F4]">New AI Study Prompt Template</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Title</label>
              <input
                type="text"
                placeholder="e.g. 5-Mark Trial Balance Rectification Prompt"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none capitalize"
              >
                <option value="explanation">Explanation</option>
                <option value="five_mark">5-Mark Answer</option>
                <option value="ten_mark">10-Mark Answer</option>
                <option value="flashcards">Flashcards</option>
                <option value="formula">Formula Breakdown</option>
                <option value="case_study">Case Study</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">Prompt Text</label>
            <textarea
              rows={3}
              placeholder="Enter the engineered prompt..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              required
              className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl p-3 text-xs text-[#F1F2F4] font-mono focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-4 py-2 rounded-xl bg-[#111218] text-xs text-[#9B9CAA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold text-xs"
            >
              Publish Prompt
            </button>
          </div>
        </form>
      )}

      {/* Prompts List */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3 shadow-xl">
        {prompts.map((p) => (
          <div
            key={p.id}
            className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-start justify-between gap-4 text-xs"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#F1F2F4]">{p.title}</span>
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#B6F36A]/15 text-[#B6F36A] uppercase">
                  {p.category}
                </span>
              </div>
              <p className="text-[11px] text-[#9B9CAA] font-mono line-clamp-2">{p.content}</p>
            </div>
            <button
              onClick={() => handleDelete(p.id)}
              className="p-1.5 rounded-lg text-[#F87171] hover:bg-[#F87171]/10 transition-colors shrink-0"
              title="Delete prompt"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

