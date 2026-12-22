'use client';

import React, { useEffect, useState } from 'react';
import { BrainCircuit, Search, Sparkles } from 'lucide-react';
import { GuideMarkdown } from './GuideMarkdown';
import { SaveCardsButton } from './LockieCards';
import { MyCards } from './MyCards';

interface MemoryAid {
  id: string;
  subject_id: string;
  title: string;
  aid_type: string;
  mnemonic: string;
  explanation: string;
  formula_cue: string;
  source_label: string;
  is_featured: boolean;
  subject_name?: string;
  subject_code?: string;
}

interface SubjectOption {
  id: string;
  name: string;
  code: string;
}

export function MemoryLabView() {
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [items, setItems] = useState<MemoryAid[]>([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [search, setSearch] = useState('');
  const [semesterLabel, setSemesterLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const [topicTitle, setTopicTitle] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [generating, setGenerating] = useState(false);
  const [personalTrick, setPersonalTrick] = useState<{
    mnemonic: string;
    explanation: string;
    formulaCue: string;
  } | null>(null);
  const [trickTopic, setTrickTopic] = useState('');
  const [cardsKey, setCardsKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const params = new URLSearchParams();
        if (selectedSubject) params.set('subjectId', selectedSubject);
        if (search.trim()) params.set('q', search.trim());
        const res = await fetch(`/api/guide/memory-lab?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) setLoadError(data.error || 'Could not load memory hooks right now.');
          return;
        }
        if (!cancelled) {
          setSubjects(data.subjects ?? []);
          setItems(data.items ?? []);
          setSemesterLabel(data.semesterName || `Semester ${data.semesterNumber || 1}`);
        }
      } catch {
        if (!cancelled) setLoadError('Could not load memory hooks right now. Please check your connection and retry.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedSubject, search, retryCount]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicTitle.trim() || generating) return;
    setGenerating(true);
    setErrorMsg('');
    try {
      const pickedSub = subjects.find((s) => s.id === selectedSubject)?.name || subjectName || 'TAPMI Course';
      const res = await fetch('/api/guide/memory-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: pickedSub,
          topicTitle: topicTitle.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not craft memory hook.');
      setPersonalTrick(json.aid);
      setTrickTopic(topicTitle.trim());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setGenerating(false);
    }
  };

  return (
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[var(--amber-soft)] px-3 py-1 text-xs font-semibold text-[var(--text)]">
              <BrainCircuit className="h-3.5 w-3.5 text-[var(--amber)]" />
              Memory Lab {semesterLabel ? `· ${semesterLabel}` : ''}
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[var(--text)] sm:text-3xl">
              Make it stick, forever 🧠
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Silly tricks, serious marks. Flip your own cards, build a trick for anything, or steal one from the approved list.
            </p>
          </div>
        </header>

        <MyCards refreshKey={cardsKey} />

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
            <Sparkles className="h-4 w-4 text-[var(--amber)]" />
            Something refusing to stay in your head? Trick it 😈
          </h2>
          <form onSubmit={handleGenerate} className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="e.g., Cramer's Rule, Law of Diminishing Marginal Utility, Elasticity..."
              aria-label="Concept name for memory trick"
              className="min-h-[44px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="Subject (optional)"
              aria-label="Subject name (optional)"
              className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] sm:w-48"
            />
            <button
              type="submit"
              disabled={generating || topicTitle.trim().length < 2}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--amber)] px-5 text-sm font-semibold text-[var(--text-on-amber)] transition hover:bg-[var(--amber-hover)] disabled:opacity-50"
            >
              {generating ? 'Cooking… 🍳' : 'Build my trick'}
            </button>
          </form>
          {errorMsg && <p className="mt-2 text-xs text-[var(--danger-text)]">{errorMsg}</p>}

          {personalTrick && (
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                Lockie cooked this for you 👨‍🍳
              </div>
              <p className="mt-1 text-base font-bold text-[var(--text)]">{personalTrick.mnemonic}</p>
              <div className="mt-2 text-sm text-[var(--text)]">
                <GuideMarkdown content={personalTrick.explanation} />
              </div>
              {personalTrick.formulaCue && (
                <p className="mt-2 text-xs text-[var(--text-muted)]">Formula cue: {personalTrick.formulaCue}</p>
              )}
              <div className="mt-3">
                <SaveCardsButton
                  key={`${trickTopic}:${personalTrick.mnemonic}`}
                  kind="trick"
                  topicTitle={trickTopic}
                  cards={[
                    {
                      front: `What is the trick for ${trickTopic}?`,
                      back: [personalTrick.mnemonic, personalTrick.explanation, personalTrick.formulaCue].filter(Boolean).join('\n\n'),
                    },
                  ]}
                  onSaved={() => setCardsKey((n) => n + 1)}
                />
              </div>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search approved tricks…"
                aria-label="Filter approved mnemonics"
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--card)] pl-9 pr-3 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              aria-label="Filter by subject"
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

          {loading ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--text-muted)]">
              Loading the good stuff…
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-6 text-center space-y-3">
              <p className="text-sm text-[var(--text)]">{loadError}</p>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center text-sm text-[var(--text-muted)]">
              Nothing here yet 🦗 Build your own trick above, it takes one tap.
            </div>
          ) : (
            <div className="motion-stagger grid gap-4 md:grid-cols-2">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="motion-lift flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent-text)]">
                        {item.subject_code || 'Subject'} · {item.aid_type.replace('_', ' ')}
                      </span>
                      {item.is_featured && (
                        <span className="rounded-full bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]">
                          Featured
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold text-[var(--text)]">{item.title}</h3>
                    <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text)]">
                      {item.mnemonic}
                    </div>
                    {item.explanation && (
                      <div className="mt-2.5 text-sm text-[var(--text-muted)]">
                        <GuideMarkdown content={item.explanation} />
                      </div>
                    )}
                  </div>
                  <div className="mt-3">
                    <SaveCardsButton
                      kind="trick"
                      topicTitle={item.title}
                      subjectId={item.subject_id}
                      cards={[
                        {
                          front: `What is the trick for ${item.title}?`,
                          back: [item.mnemonic, item.explanation, item.formula_cue].filter(Boolean).join('\n\n'),
                        },
                      ]}
                      onSaved={() => setCardsKey((n) => n + 1)}
                    />
                  </div>
                  {(item.formula_cue || item.source_label) && (
                    <div className="mt-3 border-t border-[var(--border)] pt-2.5 text-xs text-[var(--text-muted)]">
                      {item.formula_cue ? <div>Formula: {item.formula_cue}</div> : null}
                      {item.source_label ? <div>Source: {item.source_label}</div> : null}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
  );
}
