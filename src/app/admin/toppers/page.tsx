'use client';

import React, { useState } from 'react';
import {
  Trophy,
  CheckCircle2,
  Trash2,
  Plus,
  UserCheck,
} from 'lucide-react';
import { DEMO_TOPPERS_ADVICE } from '@/lib/demo-data';

export default function AdminToppersPage() {
  const [adviceList, setAdviceList] = useState(DEMO_TOPPERS_ADVICE);

  const handleApprove = (id: string) => {
    setAdviceList(
      adviceList.map((a) => (a.id === id ? { ...a, status: 'published' } : a))
    );
  };

  const handleDelete = (id: string) => {
    setAdviceList(adviceList.filter((a) => a.id !== id));
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold text-[#FBBF24] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5" />
          <span>Peer Content Moderation</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Topper&apos;s Advice Submissions
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Review, approve, or edit advice submitted by BBA seniors before publishing to the student hub.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        {adviceList.map((advice) => (
          <div
            key={advice.id}
            className="p-5 rounded-xl bg-[#111218] border border-[#2A2C35] flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-xs"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#F1F2F4] text-sm">{advice.title}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80]">
                  {advice.status.toUpperCase()}
                </span>
              </div>
              <div className="text-[11px] text-[#9B9CAA]">
                By {advice.contributor_name} ({advice.contributor_pseudonym}) • {advice.contributor_batch}
              </div>
              <p className="text-xs text-[#9B9CAA] leading-relaxed max-w-2xl">
                {advice.content}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              <button
                onClick={() => handleDelete(advice.id)}
                className="px-3 py-1.5 rounded-lg bg-[#1D1F26] text-[#F87171] hover:bg-[#F87171]/10 text-xs font-semibold transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

