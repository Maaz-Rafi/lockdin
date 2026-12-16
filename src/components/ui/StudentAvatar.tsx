'use client';

import React, { useRef, useState } from 'react';
import { Camera, Check, RotateCcw, Upload } from 'lucide-react';
import { AVATAR_PRESETS, resolveAvatarPreset, type AvatarPreset } from '@/lib/auth/avatars';
import { useStudent } from '@/components/auth/StudentProvider';
import { cn } from '@/lib/utils';

function PresetMotifSvg({ preset }: { preset: AvatarPreset }) {
  const id = `av-${preset.key}`;
  return (
    <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={preset.bgStart} />
          <stop offset="100%" stopColor={preset.bgEnd} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      {/* Friendly mascot head */}
      <circle cx="32" cy="36" r="16" fill={preset.faceBg} />
      {/* Eyes + smile */}
      {preset.motif === 'wink' ? (
        <>
          <circle cx="26" cy="35" r="2.2" fill="#202B36" />
          <path d="M35 35 Q38 32 41 35" stroke="#202B36" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <circle cx="26" cy="35" r="2.1" fill="#FFFFFF" />
          <circle cx="38" cy="35" r="2.1" fill="#FFFFFF" />
          <circle cx="26" cy="35" r="1" fill="#202B36" />
          <circle cx="38" cy="35" r="1" fill="#202B36" />
        </>
      )}
      <path d="M27 41 Q32 45 37 41" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      {/* Top motif */}
      {preset.motif === 'crown' && (
        <path d="M22 22 L25 13 L32 19 L39 13 L42 22 Z" fill={preset.accent} stroke="#202B36" strokeWidth="1.5" strokeLinejoin="round" />
      )}
      {preset.motif === 'star' && (
        <polygon points="32,8 35,15 43,15 37,20 39,27 32,22 25,27 27,20 21,15 29,15" fill={preset.accent} />
      )}
      {preset.motif === 'bolt' && (
        <polygon points="34,8 25,21 31,21 29,29 39,17 33,17" fill={preset.accent} stroke="#202B36" strokeWidth="1.2" />
      )}
      {preset.motif === 'flame' && (
        <path d="M32 9 C38 15 39 22 32 24 C25 22 26 15 32 9 Z" fill={preset.accent} />
      )}
      {preset.motif === 'headphones' && (
        <>
          <path d="M16 35 C16 20 48 20 48 35" stroke="#202B36" strokeWidth="3" fill="none" strokeLinecap="round" />
          <rect x="13" y="31" width="5" height="9" rx="2.5" fill={preset.accent} />
          <rect x="46" y="31" width="5" height="9" rx="2.5" fill={preset.accent} />
        </>
      )}
      {preset.motif === 'glasses' && (
        <>
          <circle cx="26" cy="35" r="5" stroke={preset.accent} strokeWidth="2.2" fill="none" />
          <circle cx="38" cy="35" r="5" stroke={preset.accent} strokeWidth="2.2" fill="none" />
          <line x1="31" y1="35" x2="33" y2="35" stroke={preset.accent} strokeWidth="2.2" />
        </>
      )}
      {preset.motif === 'heart' && (
        <path d="M32 22 C28 18 22 18 22 14 C22 11 26 9 32 13 C38 9 42 11 42 14 C42 18 36 18 32 22 Z" fill={preset.accent} />
      )}
      {preset.motif === 'moon' && (
        <path d="M36 10 C28 11 26 20 33 23 C28 24 23 19 25 13 C27 9 32 8 36 10 Z" fill={preset.accent} />
      )}
      {preset.motif === 'book' && (
        <rect x="24" y="13" width="16" height="10" rx="2" fill={preset.accent} />
      )}
      {preset.motif === 'cap' && (
        <path d="M22 22 Q32 12 42 22 Z" fill={preset.accent} />
      )}
      {(preset.motif === 'coin' || preset.motif === 'spark' || preset.motif === 'rocket' || preset.motif === 'ears' || preset.motif === 'beanie') && (
        <circle cx="32" cy="15" r="5" fill={preset.accent} />
      )}
    </svg>
  );
}

export function StudentAvatar({
  name,
  seed,
  avatarKey,
  avatarUrl,
  avatarStatus,
  size = 'md',
  goldRing = false,
  className = '',
}: {
  name?: string | null;
  seed?: string | null;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarStatus?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  goldRing?: boolean;
  className?: string;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  const dims: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string> = {
    xs: 'h-6 w-6',
    sm: 'h-8 w-8',
    md: 'h-9 w-9',
    lg: 'h-12 w-12',
    xl: 'h-16 w-16',
  };

  const showCustomPhoto =
    avatarStatus === 'approved' &&
    Boolean(avatarUrl) &&
    avatarUrl!.startsWith('/api/student/avatar') &&
    !imgBroken;

  const preset = resolveAvatarPreset(avatarKey, seed || name || 'lockdin');

  const inner = showCustomPhoto ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl!}
      alt={`${name || 'Student'} avatar`}
      onError={() => setImgBroken(true)}
      className="h-full w-full rounded-full object-cover"
    />
  ) : (
    <div className="h-full w-full overflow-hidden rounded-full">
      <PresetMotifSvg preset={preset} />
    </div>
  );

  if (goldRing) {
    return (
      <span
        className={cn('inline-flex shrink-0 items-center justify-center rounded-full p-[2px]', dims[size], className)}
        style={{ background: 'var(--gold-foil)' }}
      >
        <span className="h-full w-full rounded-full bg-[var(--surface)] overflow-hidden flex items-center justify-center">
          {inner}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--surface-2)]',
        dims[size],
        className,
      )}
    >
      {inner}
    </span>
  );
}

export function AvatarCustomizer() {
  const { profile, setProfile } = useStudent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const selectPreset = async (key: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/student/avatar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_key: key }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update avatar.');
      setProfile(json.profile);
      setStatusMsg('Avatar style updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update avatar.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (file: File) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/student/avatar', {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Photo upload failed.');
      setProfile(json.profile);
      setStatusMsg('Profile photo uploaded & verified!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const removeCustom = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await fetch('/api/student/avatar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not reset photo.');
      setProfile(json.profile);
      setStatusMsg('Switched back to preset avatar.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset photo.');
    } finally {
      setBusy(false);
    }
  };

  const activeKey = profile.avatar_key || resolveAvatarPreset(null, profile.id).key;

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <StudentAvatar
            name={profile.nickname || profile.full_name}
            seed={profile.id}
            avatarKey={profile.avatar_key}
            avatarUrl={profile.avatar_url}
            avatarStatus={profile.avatar_status}
            size="xl"
          />
          <div>
            <h2 className="type-card-title text-[var(--text)]">Profile Avatar</h2>
            <p className="text-xs text-[var(--text-2)]">
              Pick one of 16 LOCKD.IN characters or upload your own square PNG/JPEG/WebP photo (max 2 MB).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label="Upload custom profile photo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleUpload(f);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            {profile.avatar_status === 'approved' ? <Camera size={14} /> : <Upload size={14} />}
            <span>{busy ? 'Uploading…' : 'Upload photo'}</span>
          </button>
          {profile.avatar_status === 'approved' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void removeCustom()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 py-2 text-xs font-semibold text-[var(--text-2)] hover:text-[var(--text)] disabled:opacity-50"
            >
              <RotateCcw size={14} />
              <span>Use preset</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
          {error}
        </p>
      )}
      {statusMsg && (
        <p role="status" className="text-xs font-medium text-[var(--success-text)]">
          {statusMsg}
        </p>
      )}

      <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
        {AVATAR_PRESETS.map((preset) => {
          const isSelected = profile.avatar_status !== 'approved' && activeKey === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              disabled={busy}
              aria-pressed={isSelected}
              aria-label={`Select ${preset.label} avatar`}
              title={preset.label}
              onClick={() => void selectPreset(preset.key)}
              className={cn(
                'relative flex aspect-square items-center justify-center rounded-2xl border-2 p-1 transition-all',
                isSelected
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35 scale-[1.03]'
                  : 'border-[var(--line)] hover:border-[var(--line-strong)]',
              )}
            >
              <div className="h-full w-full overflow-hidden rounded-xl">
                <PresetMotifSvg preset={preset} />
              </div>
              {isSelected && (
                <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-[var(--accent)] text-[#202B36] shadow">
                  <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
