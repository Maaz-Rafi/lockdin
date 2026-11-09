'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Swords,
  Archive,
  Search,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { DEMO_SUBJECTS } from '@/lib/demo-data';

export default function SubjectsPage() {
  const [search, setSearch] = useState('');
  const [selectedSemester, setSelectedSemester] = useState(1);

  const filtered = DEMO_SUBJECTS.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase()) ||
      (s.description && s.description.toLowerCase().includes(search.toLowerCase()));
    const matchesSem = s.semester === selectedSemester;
    return matchesSearch && matchesSem;
  });

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1">
              Curriculum Hub
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              Subject Command Center
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
              Explore your first-year BBA syllabus, track topic completion, and access unit materials.
            </p>
          </div>

          {/* Semester Selector Pill */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#1D1F26] border border-[#2A2C35] self-start md:self-auto">
            <button
              onClick={() => setSelectedSemester(1)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                selectedSemester === 1
                  ? 'bg-[#B6F36A] text-black shadow-sm'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              Semester 1 (Active)
            </button>
            <button
              onClick={() => setSelectedSemester(2)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                selectedSemester === 2
                  ? 'bg-[#B6F36A] text-black shadow-sm'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              Semester 2 (Upcoming)
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9B9CAA]" />
          <input
            type="text"
            placeholder="Filter subjects by name or code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl pl-9 pr-4 py-2 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none"
          />
        </div>

        {/* Subjects Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((subject) => (
            <div
              key={subject.id}
              className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#111218] text-[#B6F36A] border border-[#2A2C35]">
                    {subject.code}
                  </span>
                  <span className="text-[11px] text-[#9B9CAA]">
                    Sem {subject.semester} • {subject.units?.length || 2} Units
                  </span>
                </div>

                <h2 className="text-lg font-bold text-[#F1F2F4] group-hover:text-[#B6F36A] transition-colors mb-2">
                  {subject.name}
                </h2>
                <p className="text-xs text-[#9B9CAA] line-clamp-3 mb-6 leading-relaxed">
                  {subject.description}
                </p>
              </div>

              <div className="space-y-4 pt-4 border-t border-[#2A2C35]">
                {/* Quick Shortcuts */}
                <div className="flex items-center gap-2 text-xs">
                  <Link
                    href={`/arena?subject=${subject.slug}`}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-[11px] font-semibold text-[#F1F2F4] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Swords className="w-3 h-3 text-[#B6F36A]" />
                    <span>Duel</span>
                  </Link>
                  <Link
                    href={`/vault?subject=${subject.slug}`}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-[11px] font-semibold text-[#F1F2F4] flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Archive className="w-3 h-3 text-[#A78BFA]" />
                    <span>Vault</span>
                  </Link>
                </div>

                {/* Primary Enter Action */}
                <Link
                  href={`/subjects/${subject.slug}`}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#111218] hover:bg-[#B6F36A] hover:text-black border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-bold text-[#F1F2F4] transition-all flex items-center justify-center gap-2 group-hover:shadow-[0_0_15px_rgba(182,243,106,0.15)]"
                >
                  <span>Open Subject Hub</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="col-span-full py-12 text-center text-xs text-[#9B9CAA]">
              No subjects found matching your search.
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}

