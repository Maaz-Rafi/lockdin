'use client';

import React, { useRef, useState } from 'react';
import { Camera, Check, RotateCcw, Upload } from 'lucide-react';
import { AVATAR_PRESETS, resolveAvatarPreset, type AvatarPreset } from '@/lib/auth/avatars';
import { useStudent } from '@/components/auth/StudentProvider';
import { cn } from '@/lib/utils';

function PresetBadgeImg({ preset, className = '' }: { preset: AvatarPreset; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={preset.imageUrl}
      alt={preset.label}
      loading="lazy"
      decoding="async"
      className={cn('h-full w-full object-cover', className)}
    />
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
  square = false,
  className = '',
}: {
  name?: string | null;
  seed?: string | null;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarStatus?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  goldRing?: boolean;
  /** Fills its parent as a rounded square instead of a circle. */
  square?: boolean;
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
      <PresetBadgeImg preset={preset} />
    </div>
  );

  if (square) {
    return (
      <span className={cn('block h-full w-full overflow-hidden bg-[var(--surface-2)]', className)}>
        {showCustomPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl!} alt={`${name || 'Student'} avatar`} onError={() => setImgBroken(true)} className="h-full w-full object-cover" />
        ) : (
          <PresetBadgeImg preset={preset} className="scale-[1.07]" />
        )}
      </span>
    );
  }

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
              Pick one of 60 LOCKD.IN avatar badges or upload your own square PNG/JPEG/WebP photo (max 2 MB).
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

      <div className="grid max-h-[360px] grid-cols-5 gap-2 overflow-y-auto pr-1 sm:grid-cols-8 md:grid-cols-10">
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
                'motion-press relative flex aspect-square items-center justify-center rounded-2xl border-2 p-0.5 transition-all hover:-translate-y-0.5',
                isSelected
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/35 scale-[1.03]'
                  : 'border-[var(--line)] hover:border-[var(--line-strong)]',
              )}
            >
              <div className="h-full w-full overflow-hidden rounded-xl">
                <PresetBadgeImg preset={preset} />
              </div>
              {isSelected && (
                <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--accent)] text-[#202B36] shadow">
                  <Check size={10} strokeWidth={3} aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
