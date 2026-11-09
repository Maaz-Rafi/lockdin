'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  LifeBuoy,
  AlertTriangle,
  Download,
  CheckCircle2,
  BookOpen,
  ArrowRight,
  Flame,
  FileCheck,
  HelpCircle,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_RESCUE_KIT, DEMO_SUBJECTS } from '@/lib/demo-data';

export default function RescueKitPage() {
  const [selectedSubject, setSelectedSubject] = useState('accounting');
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    c1: true,
    c2: false,
    c3: false,
    c4: false,
  });

  const toggleChecklist = (id: string) => {
    setChecklist((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currentSubject = DEMO_SUBJECTS.find((s) => s.slug === selectedSubject) || DEMO_SUBJECTS[0];
  const kit = DEMO_RESCUE_KIT;

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Urgent Emergency Header */}
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#201518] via-[#1D1F26] to-[#1D1F26] border border-[#FF826C]/40 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#FF826C]/5 rounded-full blur-3xl pointer-events-none" />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FF826C]/15 border border-[#FF826C]/30 text-[11px] font-bold text-[#FF826C] mb-3 uppercase">
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>Last-Night Survival Protocol</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
                Last-Night Rescue Kit
              </h1>
              <p className="text-xs sm:text-sm text-[#9B9CAA] mt-2 max-w-xl leading-relaxed">
                High-yield revision cards, critical definitions, common exam traps, and emergency checklists for BBA exams.
              </p>
            </div>

            <button
              onClick={() => alert('Generating single-page Emergency PDF revision pack...')}
              className="px-5 py-3 rounded-xl bg-[#FF826C] hover:bg-[#FF826C]/90 text-black font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(255,130,108,0.3)] shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Download 1-Page Summary Pack</span>
            </button>
          </div>
        </div>

        {/* Academic Disclaimer Notice */}
        <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-start gap-3 text-xs text-[#9B9CAA]">
          <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-[#F1F2F4]">Academic Guidance Disclaimer:</span> Topic prioritisations and high-yield traps reflect student study experience and historical syllabus focus. They are study recommendations, not guaranteed university exam predictions.
          </div>
        </div>

        {/* Subject Switcher Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {DEMO_SUBJECTS.map((s) => (
            <button
              key={s.slug}
              onClick={() => setSelectedSubject(s.slug)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                selectedSubject === s.slug
                  ? 'bg-[#FF826C] text-black shadow-sm'
                  : 'bg-[#1D1F26] text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              {s.name} ({s.code})
            </button>
          ))}
        </div>

        {/* 2-Column Bento: High-Yield Cards & Emergency Checklist */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: High-Yield Content Cards */}
          <div className="lg:col-span-2 space-y-4">
            <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#FF826C]" />
              <span>High-Yield Revision Cards ({currentSubject.name})</span>
            </h2>

            {kit.items?.map((item) => (
              <div
                key={item.id}
                className="p-5 sm:p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#F1F2F4]">{item.title}</h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#111218] text-[#FF826C] border border-[#2A2C35] uppercase">
                    {item.item_type}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#F1F2F4] whitespace-pre-line leading-relaxed font-mono">
                  {item.content}
                </div>
              </div>
            ))}
          </div>

          {/* Right Col: Midnight Checklist & Strategy */}
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4">
              <div className="flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#B6F36A]" />
                <h3 className="text-sm font-bold text-[#F1F2F4]">Last-Night Checklist</h3>
              </div>
              <p className="text-[11px] text-[#9B9CAA]">
                Complete these 4 essentials before calling it a night.
              </p>

              <div className="space-y-2.5">
                {[
                  { id: 'c1', text: 'Revise 3 Golden Rules (Assets/Liab/Equity/Rev/Exp)' },
                  { id: 'c2', text: 'Memorize Accrual & Prudence definition verbatim' },
                  { id: 'c3', text: 'Solve 1 complete trial balance adjustment problem' },
                  { id: 'c4', text: 'Review Trade Discount vs Cash Discount recording rules' },
                ].map((task) => (
                  <button
                    key={task.id}
                    onClick={() => toggleChecklist(task.id)}
                    className="w-full p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#3A3C45] flex items-start gap-3 text-left transition-colors"
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        checklist[task.id] ? 'text-[#B6F36A] fill-[#B6F36A]/20' : 'text-[#9B9CAA]'
                      }`}
                    />
                    <span
                      className={`text-xs ${
                        checklist[task.id] ? 'line-through text-[#9B9CAA]' : 'text-[#F1F2F4]'
                      }`}
                    >
                      {task.text}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick 1v1 Battle CTA */}
            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#B6F36A]/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#B6F36A]">Pre-Exam Warmup</span>
                <span className="text-[10px] text-[#9B9CAA]">10 Questions</span>
              </div>
              <h4 className="font-bold text-sm text-[#F1F2F4]">Speed-Test Your Knowledge</h4>
              <p className="text-xs text-[#9B9CAA]">
                Run a rapid 5-minute duel in Accounting Journal Entries to verify your retention.
              </p>
              <Link
                href="/arena/create?subject=accounting"
                className="w-full py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Launch Duel</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

