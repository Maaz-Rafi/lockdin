'use client';

import Link from 'next/link';
import {
  Users,
  Swords,
  BookOpen,
  Brain,
  ShieldCheck,
  ArrowRight,
  ScrollText,
} from 'lucide-react';

export default function AdminOverviewPage() {
  return (
    <div className="space-y-6">
      {/* Overview Header */}
      <div>
        <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1">
          System Overview
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          Admin Control Center
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Authoritative management for curriculum, student access, notes vault, AI question banking, and match rooms.
        </p>
      </div>

      {/* 4 Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Active Students</span>
            <Users className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4]">142</div>
          <div className="text-[10px] text-[#4ADE80] font-semibold">+18 this week</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Student Access</span>
            <ShieldCheck className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <Link href="/admin/users" className="inline-block text-sm font-bold text-[#B6F36A] hover:underline">Manage students</Link>
          <div className="text-[10px] text-[#9B9CAA]">Google sign-in activates free access</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Battles Completed</span>
            <Swords className="w-4 h-4 text-[#A78BFA]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4]">89</div>
          <div className="text-[10px] text-[#B6F36A] font-semibold">1v1 Matches</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>AI Questions Bank</span>
            <Brain className="w-4 h-4 text-[#FF826C]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4]">45</div>
          <div className="text-[10px] text-[#9B9CAA]">10 Accounting Seeded</div>
        </div>
      </div>

      {/* 2-Column Bento: Student Access & Quick Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Student Access */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#FBBF24]" />
                <span>Student accounts and subscriptions</span>
              </h2>
              <p className="text-xs text-[#9B9CAA]">
                Suspend or restore accounts and manage premium subscription grants.
              </p>
            </div>
            <Link href="/admin/users" className="text-xs text-[#A78BFA] font-bold hover:underline">
              View All Users →
            </Link>
          </div>

        </div>

        {/* Right Col: Admin Shortcuts & Audit Snippet */}
        <div className="space-y-4">
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
            <h3 className="font-bold text-sm text-[#F1F2F4]">Management Quicklinks</h3>
            <div className="space-y-2">
              <Link
                href="/admin/questions"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <Brain className="w-4 h-4 text-[#B6F36A]" />
                  <span>Generate Questions (Gemini)</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/subjects"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#A78BFA]" />
                  <span>Curriculum & Syllabus Editor</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/audit-logs"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#FF826C] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <ScrollText className="w-4 h-4 text-[#FF826C]" />
                  <span>View Security Audit Logs</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

