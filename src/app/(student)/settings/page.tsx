'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Save,
  ArrowLeft,
  Eye,
} from 'lucide-react';
import { ReplayIntroduction } from '@/components/experience/StudentIntroduction';
import { buttonClass, panelClass } from '@/components/experience/ui';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';

export default function SettingsPage() {
  const { profile, setProfile } = useStudent();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [nickname, setNickname] = useState(profile.nickname || '');
  const [isPublic, setIsPublic] = useState(profile.is_public ?? true);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true); setSaved(false);
    try {
      const response = await fetch('/api/student/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nickname, is_public: isPublic }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Settings could not be saved.');
      setProfile(data.profile); setSaved(true);
    } catch (error) { setError(error instanceof Error ? error.message : 'Settings could not be saved.'); }
    finally { setSaving(false); }
  };

  return (
    <PageShell>
      <div className="max-w-xl mx-auto space-y-6">
        <section className={panelClass}>
          <h2 className="font-semibold">Help and feedback</h2>
          <div className="flex flex-wrap gap-2">
            <ReplayIntroduction />
            <Link href="/feedback?new=1&amp;from=/settings" className={buttonClass}>Report a Problem</Link>
            <Link href="/feedback" className={buttonClass}>My Reports</Link>
          </div>
        </section>
        <div className="flex items-center gap-2 text-xs text-[#9B9CAA]">
          <Link href="/profile" className="hover:text-[#F1F2F4] flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Profile</span>
          </Link>
          <span>/</span>
          <span className="text-[#F1F2F4] font-semibold">Account Settings</span>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#F1F2F4]">
              Profile & Privacy Settings
            </h1>
            <p className="text-xs text-[#9B9CAA]">
              Manage your student display nickname and public leaderboard visibility.
            </p>
          </div>

          {error && <p role="alert" className="text-sm text-[#FF826C]">{error}</p>}
          {saved && (
            <div className="p-3 rounded-xl bg-[#4ADE80]/10 border border-[#4ADE80]/30 text-xs text-[#4ADE80] flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Settings updated successfully!</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label htmlFor="student-email" className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Google Authenticated Email (Read-only)
              </label>
              <input
                id="student-email"
                type="text"
                disabled
                value={profile.email}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#9B9CAA] cursor-not-allowed opacity-75"
              />
            </div>

            <div>
              <label htmlFor="student-name" className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Official Student Name
              </label>
              <input id="student-name"
                type="text"
                disabled
                value={profile.full_name || ''}
                className="w-full bg-[#111218] border border-[#2A2C35] rounded-xl px-3 py-2 text-xs text-[#9B9CAA] cursor-not-allowed opacity-75"
              />
            </div>

            <div>
              <label htmlFor="student-nickname" className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Display Nickname (Used in 1v1 Battle Arena & Doubt Drop)
              </label>
              <input id="student-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Adi, TheJournalAce"
                className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl px-3 py-2 text-xs text-[#F1F2F4] focus:outline-none"
              />
            </div>

            {/* Privacy Toggle */}
            <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between">
              <div className="space-y-0.5 max-w-sm">
                <div className="text-xs font-bold text-[#F1F2F4] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[#B6F36A]" />
                  <span id="leaderboard-participation">Public Leaderboard Participation</span>
                </div>
                <div id="leaderboard-participation-description" className="text-[11px] text-[#9B9CAA]">
                  If disabled, you can still play battles and quizzes, but your rank will remain private.
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isPublic}
                aria-labelledby="leaderboard-participation"
                aria-describedby="leaderboard-participation-description"
                onClick={() => setIsPublic(value => !value)}
                className={`w-11 h-6 flex shrink-0 items-center rounded-full p-1 transition-colors ${
                  isPublic ? 'bg-[#B6F36A]' : 'bg-[#2A2C35]'
                }`}
              >
                <div
                  className={`bg-black w-4 h-4 rounded-full shadow-md transform transition-transform ${
                    isPublic ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(182,243,106,0.25)]"
            >
              <Save className="w-4 h-4" />
              <span>Save Changes</span>
            </button>
          </form>
        </div>
      </div>
    </PageShell>
  );
}

