'use client';

import { studentDisplayName } from '@/lib/auth/display-name';
import React from 'react';
import Link from 'next/link';
import { Settings, ShieldCheck, Zap } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';

export default function ProfilePage() {
  const { profile, xp } = useStudent();

  return (
    <PageShell>
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Profile Header Banner */}
        <div className="p-6 sm:p-8 rounded-2xl bg-[var(--surface)] border border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)] flex items-center justify-center font-black text-2xl text-[var(--accent)]">
              {studentDisplayName(profile)[0]}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text)]">
                  {studentDisplayName(profile)}
                </h1>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  Approved Student
                </span>
              </div>
              <div className="text-xs text-[var(--text-2)] mt-0.5">
                Nickname: <span className="text-[var(--accent)] font-semibold">{profile.nickname}</span> • {profile.email}
              </div>
              <div className="text-xs text-[var(--text-2)]">
                Bachelor of Business Administration (BBA) • Semester {profile.semester}
              </div>
            </div>
          </div>

          <Link
            href="/settings"
            className="px-4 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[#F1F2F4] text-xs font-semibold text-[var(--text)] transition-colors flex items-center gap-2 self-start sm:self-auto"
          >
            <Settings className="w-4 h-4 text-[var(--text-2)]" />
            <span>Profile Settings</span>
          </Link>
        </div>

        <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-center">
          <Zap className="w-5 h-5 text-[var(--accent)] mx-auto mb-1 fill-[var(--accent)]" />
          <div data-testid="profile-total-xp" className="text-2xl font-black text-[var(--text)]">{xp ?? '—'}</div>
          <div className="text-xs text-[var(--text-2)] uppercase font-bold">Total Profile XP</div>
        </div>
      </div>
    </PageShell>
  );
}
