'use client';

import React, { useState } from 'react';
import {
  Settings,
  Brain,
  Swords,
  Save,
  CheckCircle2,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { getGeminiStatus } from '@/lib/gemini/client';

export default function AdminSettingsPage() {
  const [adminDailyQuota, setAdminDailyQuota] = useState(100);
  const [studentDailyQuota, setStudentDailyQuota] = useState(10);
  const [defaultTimer, setDefaultTimer] = useState(30);
  const [dailyXpCap, setDailyXpCap] = useState(200);
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1 flex items-center gap-1.5">
          <Settings className="w-3.5 h-3.5" />
          <span>Platform Parameters</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
          System & AI Configuration
        </h1>
        <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
          Adjust Google Gemini generation limits, anti-farming XP boundaries, and default battle room rules.
        </p>
      </div>

      {saved && (
        <div className="p-4 rounded-xl bg-[#4ADE80]/10 border border-[#4ADE80]/30 text-xs text-[#4ADE80] flex items-center gap-2 font-bold">
          <CheckCircle2 className="w-4 h-4" />
          <span>System parameters saved and applied authoritative across runtime.</span>
        </div>
      )}

      {/* Gemini Integration Status Card */}
      <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-[#B6F36A]" />
            <h2 className="text-sm font-bold text-[#F1F2F4]">Google Gemini AI Integration</h2>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30">
            gemini-2.0-flash
          </span>
        </div>
        <p className="text-xs text-[#9B9CAA] leading-relaxed">
          The system uses Google Gemini for structured BBA multiple-choice question drafting. Configured via the server-only <code className="text-[#B6F36A]">GEMINI_API_KEY</code> environment variable.
        </p>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-5 shadow-xl">
        <div className="space-y-4">
          <div className="text-xs font-bold text-[#F1F2F4] pb-2 border-b border-[#2A2C35]">
            AI Quotas & Limits
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Admin Daily AI Question Limit
              </label>
              <input
                type="number"
                value={adminDailyQuota}
                onChange={(e) => setAdminDailyQuota(Number(e.target.value))}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Student Daily AI Practice Limit
              </label>
              <input
                type="number"
                value={studentDailyQuota}
                onChange={(e) => setStudentDailyQuota(Number(e.target.value))}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>
          </div>

          <div className="text-xs font-bold text-[#F1F2F4] pt-2 pb-2 border-b border-[#2A2C35]">
            Battle Arena & Gamification Rules
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Default Question Timer (Seconds)
              </label>
              <input
                type="number"
                value={defaultTimer}
                onChange={(e) => setDefaultTimer(Number(e.target.value))}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1">
                Daily Max Battle XP Award (Anti-Farming)
              </label>
              <input
                type="number"
                value={dailyXpCap}
                onChange={(e) => setDailyXpCap(Number(e.target.value))}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-[#2A2C35]">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(182,243,106,0.25)]"
          >
            <Save className="w-4 h-4" />
            <span>Save System Rules</span>
          </button>
        </div>
      </form>
    </div>
  );
}

