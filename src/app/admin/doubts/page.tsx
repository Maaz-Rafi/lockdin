'use client';

import React, { useState } from 'react';
import {
  MessageCircleQuestion,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  Flag,
} from 'lucide-react';

export default function AdminDoubtsPage() {
  const [reports] = useState([
    {
      id: 'rep-1',
      questionTitle: 'Why is Machinery installation wage capitalized?',
      author: 'Rahul_BBA26',
      reason: 'Flagged for duplicate question check',
      status: 'review',
      time: '1h ago',
    },
  ]);

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <MessageCircleQuestion className="w-3.5 h-3.5" />
          <span>Forum Safety</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Doubt Drop Moderation
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Monitor academic forum questions, resolve flagged spam, and maintain student privacy.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        <div className="flex items-center justify-between pb-2 border-b border-[#2A2C35]">
          <h2 className="text-base font-bold text-[#F1F2F4]">Flagged Posts & Reports</h2>
          <span className="text-xs text-[#9B9CAA]">Zero-trust student safety</span>
        </div>

        {reports.map((rep) => (
          <div
            key={rep.id}
            className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-xs"
          >
            <div>
              <div className="font-bold text-[#F1F2F4]">{rep.questionTitle}</div>
              <div className="text-[11px] text-[#9B9CAA]">
                Author: {rep.author} • Reason: <span className="text-[#FBBF24]">{rep.reason}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => alert('Report dismissed; post marked verified.')}
                className="px-3 py-1.5 rounded-lg bg-[#4ADE80] text-black font-bold text-xs"
              >
                Approve Post
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

