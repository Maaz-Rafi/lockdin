'use client';

import React, { useEffect, useState } from 'react';
import { Moon, Sparkles } from 'lucide-react';
import { GuideMarkdown } from './GuideMarkdown';

export function LastPointsView({ subjectId }: { subjectId: string }) {
  const [points, setPoints] = useState<{
    oneLiners: Array<{ id: string; title: string; content: string }>;
    highWeightageTopics: Array<{ id: string; name: string; exam_weightage: number; description: string }>;
    personalTraps: Array<{ id: string; misconception_summary: string; correct_concept_summary: string }>;
  } | null>(null);
  const [lastNight, setLastNight] = useState<{
    focusTopics: Array<{ id: string; name: string; score: number; examWeightage: number }>;
    calmGuidance: string;
  } | null>(null);

  useEffect(() => {
    if (!subjectId) return;
    let active = true;
    Promise.all([
      fetch(`/api/guide/last-points?subjectId=${encodeURIComponent(subjectId)}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/guide/last-night?subjectId=${encodeURIComponent(subjectId)}`).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([p, ln]) => {
        if (!active) return;
        if (p) setPoints(p);
        if (ln) setLastNight(ln);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [subjectId]);

  return (
    <div className="space-y-4">
      {lastNight && (
        <div className="rounded-xl border border-[var(--blue)]/40 bg-[var(--blue-soft)] p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-[var(--blue-on-surface)]">
            <Moon className="h-4 w-4" />
            Calm Last-Night Triage
          </div>
          <p className="text-xs text-[var(--text)]">{lastNight.calmGuidance}</p>
          {lastNight.focusTopics.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--text-2)]">
              {lastNight.focusTopics.map((t) => (
                <li key={t.id}>
                  • <strong>{t.name}</strong> ({t.examWeightage}% weightage · current {t.score}%)
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {points && (
        <div className="space-y-3">
          <h4 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--text-2)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
            Last-Minute Cram Points & Personal Traps
          </h4>

          {points.oneLiners.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs space-y-1"
            >
              <p className="font-bold text-[var(--text)]">{item.title}</p>
              <GuideMarkdown content={item.content} />
            </div>
          ))}

          {points.personalTraps.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--danger)]">Your Watch-Outs (from Mistake Notebook)</p>
              {points.personalTraps.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--danger)]/30 bg-[var(--surface-2)] p-3 text-xs space-y-1"
                >
                  <p className="font-semibold text-[var(--text)]">{m.misconception_summary}</p>
                  <p className="text-[var(--text-2)]">Fix: {m.correct_concept_summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
