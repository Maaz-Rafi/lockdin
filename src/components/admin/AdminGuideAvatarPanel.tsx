'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { History, RotateCcw, Upload } from 'lucide-react';
import { Lockie, type LockieState } from '@/components/guide/Lockie';
import { LOCKIE_CANONICAL_STATES } from '@/lib/guide/lockie.mjs';

interface AvatarConfigState {
  enabled: boolean;
  motion_intensity: 'off' | 'low' | 'normal';
  teaser_enabled: boolean;
  manifest: {
    states: Record<string, string>;
  };
}

export function AdminGuideAvatarPanel({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [config, setConfig] = useState<AvatarConfigState | null>(null);
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [versions, setVersions] = useState<Array<Record<string, unknown>>>([]);
  const [previewState, setPreviewState] = useState<LockieState>('idle');
  const [uploadStateKey, setUploadStateKey] = useState<string>('idle');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/guide/avatar');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load avatar settings.');
      setConfig(json.config);
      setAssets(json.assets ?? []);
      setVersions(json.manifestVersions ?? []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load avatar settings.');
    }
  }, [onError]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const publishConfig = async (next: AvatarConfigState, note = 'Published avatar config') => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/guide/avatar/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...next, note }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not publish avatar config.');
      onNotice('Published Lockie avatar configuration.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not publish avatar config.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpload = async (file: File | null) => {
    if (!file || !config) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('stateKey', uploadStateKey);
      form.append('file', file);
      const res = await fetch('/api/admin/guide/avatar/upload', {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      const nextManifest = {
        ...config.manifest,
        states: {
          ...config.manifest.states,
          [uploadStateKey]: json.asset.public_url,
        },
      };
      setConfig({ ...config, manifest: nextManifest });
      onNotice(`Uploaded validated WebP for "${uploadStateKey}". Click Publish to make it live.`);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const rollback = async (versionId: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/guide/avatar/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Rollback failed.');
      onNotice('Rolled back Lockie avatar manifest.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!config) {
    return <Shimmer label="Loading Lockie avatar controls…" />;
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--text)]">Lockie Avatar Controls &amp; Asset Storage</h2>
          <p className="text-xs text-[var(--text-2)]">
            Global enable/disable, motion intensity, state preview, validated WebP uploads, and rollback.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void publishConfig(config)}
          className="min-h-11 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-60"
        >
          Publish avatar config
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)]">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Enable Lockie Avatar globally</span>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold text-[var(--text-2)]">Motion intensity</span>
          <select
            aria-label="Motion intensity"
            value={config.motion_intensity}
            onChange={(e) =>
              setConfig({
                ...config,
                motion_intensity: e.target.value as 'off' | 'low' | 'normal',
              })
            }
            className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
          >
            <option value="off">Off (static only)</option>
            <option value="low">Low (gentle float &amp; fade)</option>
            <option value="normal">Normal (designed motion)</option>
          </select>
        </label>

        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)]">
          <input
            type="checkbox"
            checked={config.teaser_enabled}
            onChange={(e) => setConfig({ ...config, teaser_enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          <span>Show logged-out Guide teaser on landing page</span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="avatar-preview-state" className="text-xs font-semibold text-[var(--text)]">
              State Preview
            </label>
            <select
              id="avatar-preview-state"
              value={previewState}
              onChange={(e) => setPreviewState(e.target.value as LockieState)}
              className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
            >
              {LOCKIE_CANONICAL_STATES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-4">
            <Lockie state={previewState} size={120} message={previewState === 'talking' ? 'Ready to study!' : null} />
            <div className="text-xs text-[var(--text-2)] space-y-1 min-w-0">
              <p className="font-semibold text-[var(--text)]">Mapped asset</p>
              <p className="break-all font-mono">{config.manifest.states[previewState] || 'fallback'}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
          <p className="text-xs font-semibold text-[var(--text)]">Upload Replacement WebP (max 512 KB)</p>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Target Lockie state"
              value={uploadStateKey}
              onChange={(e) => setUploadStateKey(e.target.value)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)]"
            >
              {LOCKIE_CANONICAL_STATES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]">
              <Upload size={14} />
              <span>Choose .webp</span>
              <input
                type="file"
                accept="image/webp,.webp"
                disabled={busy}
                onChange={(e) => void handleUpload(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>
          </div>
          <p className="text-xs text-[var(--text-2)]">
            Uploaded assets: {assets.length}. Validated for WebP magic bytes and dimensions (64–1024px) before storage.
          </p>
        </div>
      </div>

      {versions.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
            <History size={14} /> Manifest Version History &amp; Rollback
          </h3>
          <ul className="space-y-1.5 text-xs">
            {versions.slice(0, 6).map((v) => (
              <li key={String(v.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                <span>
                  <strong className="font-mono">v{String(v.version)}</strong> · {String(v.motion_intensity)} · {String(v.note || 'Published')}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void rollback(String(v.id))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold text-[var(--text)]"
                >
                  <RotateCcw size={12} /> Rollback
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
