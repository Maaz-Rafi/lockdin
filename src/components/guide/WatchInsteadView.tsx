'use client';

import React, { useEffect, useState } from 'react';
import { ExternalLink, PlayCircle, Search, Video } from 'lucide-react';

interface VideoItem {
  id: string;
  subject_id: string;
  title: string;
  youtube_url: string;
  video_id: string;
  embed_url: string;
  channel_title: string;
  duration_label: string;
  why_it_helps: string;
  subject_name?: string;
  subject_code?: string;
}

interface SubjectOption {
  id: string;
  name: string;
  code: string;
}

export function WatchInsteadView() {
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [items, setItems] = useState<VideoItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [search, setSearch] = useState('');
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [semesterLabel, setSemesterLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const params = new URLSearchParams();
        if (selectedSubject) params.set('subjectId', selectedSubject);
        if (search.trim()) params.set('q', search.trim());
        const res = await fetch(`/api/guide/videos?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) setLoadError(data.error || 'Could not load curated videos right now.');
          return;
        }
        if (!cancelled) {
          const list: VideoItem[] = data.items ?? [];
          setSubjects(data.subjects ?? []);
          setItems(list);
          setSemesterLabel(data.semesterName || `Semester ${data.semesterNumber || 1}`);
          if (list.length > 0) {
            setActiveVideo((prev) => (prev && list.some((v) => v.id === prev.id) ? prev : list[0]));
          } else {
            setActiveVideo(null);
          }
        }
      } catch {
        if (!cancelled) setLoadError('Could not load curated videos right now. Please check your connection and retry.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedSubject, search, retryCount]);

  return (
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--amber-soft)] px-3 py-1 text-xs font-semibold text-[var(--text)]">
            <Video className="h-3.5 w-3.5 text-[var(--amber)]" />
            Watch It Instead {semesterLabel ? `· ${semesterLabel}` : ''}
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-[var(--text)] sm:text-3xl">
            Curated Video Walkthroughs
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Vetted topic videos matched to your active semester chapters — watch without falling down random search rabbit holes.
          </p>
        </header>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topic videos..."
              aria-label="Search topic videos"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--card)] pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
          </div>
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            aria-label="Filter videos by subject"
            className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)]"
          >
            <option value="">All semester subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>
        </div>

        {activeVideo && (
          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
            <div className="aspect-video w-full bg-black">
              <iframe
                src={activeVideo.embed_url}
                title={activeVideo.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
            <div className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="text-xs font-medium text-[var(--blue-on-surface)]">
                  {activeVideo.subject_code || 'Course'}
                  {activeVideo.channel_title ? ` · ${activeVideo.channel_title}` : ''}
                  {activeVideo.duration_label ? ` · ${activeVideo.duration_label}` : ''}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-[var(--text)]">{activeVideo.title}</h2>
                {activeVideo.why_it_helps && (
                  <p className="mt-1 text-sm text-[var(--text-muted)]">{activeVideo.why_it_helps}</p>
                )}
              </div>
              <a
                href={activeVideo.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:opacity-90"
              >
                Open on YouTube <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </section>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--text-muted)]">
            Loading curated videos...
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-6 text-center space-y-3">
            <p className="text-sm text-[var(--text)]">{loadError}</p>
            <button
              type="button"
              onClick={() => setRetryCount((n) => n + 1)}
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue)]"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--text-muted)]">
            No curated walkthrough videos are published for this subject filter yet. Check back soon or ask Lockie in Guide Mode!
          </div>
        ) : (
          <div className="motion-stagger grid gap-3 md:grid-cols-2">
            {items.map((vid) => {
              const selected = activeVideo?.id === vid.id;
              return (
                <button
                  key={vid.id}
                  type="button"
                  onClick={() => setActiveVideo(vid)}
                  className={`motion-press motion-lift flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                    selected
                      ? 'border-[var(--amber)] bg-[var(--amber-soft)]/30'
                      : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--blue)]'
                  }`}
                >
                  <PlayCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--amber)]" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[var(--blue-on-surface)]">
                      {vid.subject_code || 'Course'}
                      {vid.duration_label ? ` · ${vid.duration_label}` : ''}
                    </div>
                    <div className="mt-0.5 font-semibold text-[var(--text)]">{vid.title}</div>
                    {vid.why_it_helps && (
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">{vid.why_it_helps}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
  );
}
