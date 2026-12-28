'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import { invalidateLearningCache } from '@/components/learning/use-learning';
import { formatSemesterLabel } from '@/lib/learning/semesters.mjs';
import { PasswordBox } from '@/components/door/PasswordBox';
import { AvatarCustomizer } from '@/components/ui/StudentAvatar';

export default function SettingsPage() {
  const router = useRouter();
  const { profile, setProfile } = useStudent();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [nickname, setNickname] = useState(profile.nickname || '');
  const [isPublic, setIsPublic] = useState(profile.is_public ?? true);
  const [batchName, setBatchName] = useState<string>('');
  const [semesters, setSemesters] = useState<Array<{ id: string; name: string; semester_number: number; academic_year?: string; batch_label?: string; is_current?: boolean }>>([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState(profile.current_semester_id || '');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/student/semester', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setSemesters(data.publishedSemesters ?? []);
        if (data.batchName) setBatchName(data.batchName);
        if (data.semesterId) setSelectedSemesterId(data.semesterId);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true); setSaved(false);
    try {
      const payload: Record<string, unknown> = { nickname, is_public: isPublic };
      if (selectedSemesterId) payload.current_semester_id = selectedSemesterId;
      const response = await fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Settings could not be saved.');
      setProfile(data.profile);
      invalidateLearningCache();
      window.dispatchEvent(new Event('lockdin-progress-updated'));
      setSaved(true);
      router.refresh();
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
        <div className="flex items-center gap-2 text-xs text-[var(--text-2)]">
          <Link href="/profile" className="hover:text-[var(--text)] flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Profile</span>
          </Link>
          <span>/</span>
          <span className="text-[var(--text)] font-semibold">Account Settings</span>
        </div>

        <AvatarCustomizer />

        {profile.college_verified_at ? <PasswordBox /> : (
          <section className={panelClass}>
            <h2 className="font-semibold">Add your college email</h2>
            <p className="text-sm text-[var(--text-2)]">Gmail login ends soon. Verify your TAPMI email once and this account keeps everything: XP, notes and LOCKD+.</p>
            <Link href="/access-pending?add=1" className={buttonClass}>Add college email</Link>
          </section>
        )}

        <div className="p-6 sm:p-8 rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl space-y-6">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text)]">
              Profile & Privacy Settings
            </h1>
            <p className="text-xs text-[var(--text-2)]">
              Manage your student display nickname and public leaderboard visibility.
            </p>
          </div>

          {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
          {saved && (
            <div className="p-3 rounded-xl bg-[var(--success-soft)] border border-[var(--success)] text-xs text-[var(--success-text)] flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
              <span>Settings updated successfully!</span>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label htmlFor="student-email" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                {profile.college_verified_at ? 'Verified college email' : 'Sign-in email'} (Read-only)
              </label>
              <input
                id="student-email"
                type="text"
                disabled
                value={profile.email}
                className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-xl px-3 py-2 text-xs text-[var(--text-2)] cursor-not-allowed opacity-75"
              />
            </div>

            <div>
              <label htmlFor="student-name" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                Official Student Name
              </label>
              <input id="student-name"
                type="text"
                disabled
                value={profile.full_name || ''}
                className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-xl px-3 py-2 text-xs text-[var(--text-2)] cursor-not-allowed opacity-75"
              />
            </div>

            <div>
              <label htmlFor="student-nickname" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                Display Nickname (Used in 1v1 Battle Arena & Doubt Drop)
              </label>
              <input id="student-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Adi, TheJournalAce"
                className="w-full bg-[var(--bg)] border border-[var(--line-strong)] focus:border-[var(--accent)] rounded-xl px-3 py-2 text-xs text-[var(--text)] focus:outline-none"
              />
            </div>

            {batchName && (
              <div>
                <label htmlFor="student-batch" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Academic Batch (Managed by Admin)
                </label>
                <input
                  id="student-batch"
                  type="text"
                  disabled
                  value={batchName}
                  className="w-full bg-[var(--bg)] border border-[var(--line)] rounded-xl px-3 py-2 text-xs text-[var(--text-2)] cursor-not-allowed opacity-75"
                />
              </div>
            )}

            {semesters.length > 0 && (
              <div>
                <label htmlFor="student-semester" className="text-xs font-semibold text-[var(--text-2)] block mb-1.5">
                  Active Academic Semester
                </label>
                <select
                  id="student-semester"
                  value={selectedSemesterId}
                  onChange={(e) => setSelectedSemesterId(e.target.value)}
                  className="w-full bg-[var(--bg)] border border-[var(--line-strong)] focus:border-[var(--accent)] rounded-xl px-3 py-2 text-xs text-[var(--text)] focus:outline-none"
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatSemesterLabel(s)}{s.is_current ? ' (Current)' : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-[var(--text-2)]">
                  Your semester decides what you see across LOCKD.IN — switch anytime.
                </p>
              </div>
            )}

            {/* Privacy Toggle */}
            <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between">
              <div className="space-y-0.5 max-w-sm">
                <div className="text-xs font-bold text-[var(--text)] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span id="leaderboard-participation">Public Leaderboard Participation</span>
                </div>
                <div id="leaderboard-participation-description" className="text-xs text-[var(--text-2)]">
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
                  isPublic ? 'bg-[var(--accent)]' : 'bg-[var(--surface-2)] border border-[var(--line-strong)]'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                    isPublic ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] font-bold text-xs hover:bg-[var(--accent-hover)] transition-all flex items-center justify-center gap-2"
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

