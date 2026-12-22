'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  FileText,
  Info,
  Map as MapIcon,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { studentDisplayName } from '@/lib/auth/display-name';
import { PageShell } from '@/components/layout/PageShell';
import { Lockie, type LockieState } from './Lockie';
import { GuideMarkdown } from './GuideMarkdown';
import { MindmapView, type MindmapEdgeData, type MindmapTopicNode } from './MindmapView';
import { MistakeNotebookPanel } from './MistakeNotebookPanel';
import { NudgeAndInsightsPanel } from './NudgeAndInsightsPanel';
import { TopicDepthPanel } from './TopicDepthPanel';

interface GuideMission {
  id: string;
  topic_id: string;
  mission_type: 'learn' | 'read' | 'practice' | 'checkpoint';
  title: string;
  scheduled_date: string;
  estimated_minutes: number;
  status: 'pending' | 'in_progress' | 'completed' | 'skipped';
  resource_id: string | null;
  page_start: number | null;
  page_end: number | null;
}

interface GuideCard {
  type: 'roadmap' | 'mindmap' | 'mission' | 'resource' | 'quiz' | 'upgrade';
  title: string;
  subtitle?: string;
  href?: string;
  actionLabel?: string;
  resourceId?: string;
}

interface GuideCitation {
  resourceId: string;
  title: string;
  label: string;
  pageNumber?: number | null;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  cards?: GuideCard[];
  citations?: GuideCitation[];
  feedbackSent?: 'up' | 'down';
}

interface BootstrapPayload {
  enabled: boolean;
  student: { id: string; name: string; semester: number };
  persona: { lockie_name: string; tone_dial: string; greeting_template: string };
  ai: { enabled: boolean; message: string | null };
  nearestExam: { id: string; name: string; start_date: string } | null;
  subjects: Array<{ id: string; name: string; code: string; slug: string }>;
  activeSubject: { id: string; name: string; code: string; slug: string } | null;
  plan: { id: string; version: number; target_exam_at: string | null; available_hours_per_day: number } | null;
  missions: GuideMission[];
  todayMissions: GuideMission[];
  readiness: { totalTopics: number; strongCount: number; shakyCount: number; untouchedCount: number; readinessPercent: number } | null;
  recentActivity: Array<{ id: string; action: string; summary: string; created_at: string }>;
  rescueKit?: { status: string; available: boolean; isOpen?: boolean } | null;
}

function daysUntilDate(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const nowIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const diff = Math.round((Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`) - Date.parse(`${nowIst}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

export function GuideWorkspace() {
  const { profile } = useStudent();
  const [tab, setTab] = useState<'missions' | 'roadmap' | 'mindmap' | 'chat'>('missions');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [mindmapData, setMindmapData] = useState<{
    nodes: MindmapTopicNode[];
    edges: MindmapEdgeData[];
    exportAllowed: boolean;
    studentWatermark: string;
  } | null>(null);

  const [lockieState, setLockieState] = useState<LockieState>('greeting');
  const [lockieBubble, setLockieBubble] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [replanning, setReplanning] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const sessionKeyRef = useRef<string>(`gsess-${Math.random().toString(36).slice(2, 10)}`);

  const loadBootstrap = useCallback(async (subId?: string) => {
    setError('');
    try {
      const qs = subId ? `?subjectId=${encodeURIComponent(subId)}` : '';
      const res = await fetch(`/api/guide/bootstrap${qs}`, { cache: 'no-store' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload) {
        throw new Error(payload?.error || 'Could not load Guide workspace.');
      }
      setData(payload as BootstrapPayload);
      if (!subId && payload.activeSubject?.id) {
        setSelectedSubjectId(payload.activeSubject.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load Guide workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (tab !== 'mindmap' || !selectedSubjectId) return;
    fetch(`/api/guide/mindmap?subjectId=${encodeURIComponent(selectedSubjectId)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (payload?.nodes) {
          setMindmapData({
            nodes: payload.nodes,
            edges: payload.edges ?? [],
            exportAllowed: Boolean(payload.exportAllowed),
            studentWatermark: payload.studentWatermark || 'tapmi-lockd.in',
          });
        }
      })
      .catch(() => {});
  }, [tab, selectedSubjectId]);

  const handleSubjectChange = (nextId: string) => {
    setSelectedSubjectId(nextId);
    setMindmapData(null);
    void loadBootstrap(nextId);
  };

  const handleCompleteMission = async (mission: GuideMission) => {
    if (completingId) return;
    setCompletingId(mission.id);
    setLockieState('working');
    try {
      const res = await fetch(`/api/guide/missions/${encodeURIComponent(mission.id)}/complete`, {
        method: 'POST',
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) throw new Error(result?.error || 'Could not mark mission complete.');

      setLockieState('celebrating');
      setLockieBubble(result?.xpAwarded ? `+${result.xpAwarded} XP! Solid progress.` : 'Mission saved!');
      window.dispatchEvent(new Event('student-xp-changed'));
      await loadBootstrap(selectedSubjectId);
      setTimeout(() => {
        setLockieState('idle');
        setLockieBubble(null);
      }, 3200);
    } catch (err) {
      setLockieState('concerned');
      setLockieBubble(err instanceof Error ? err.message : 'Could not complete mission.');
    } finally {
      setCompletingId(null);
    }
  };

  const handleReplan = async () => {
    if (!selectedSubjectId || replanning) return;
    setReplanning(true);
    setLockieState('working');
    setLockieBubble('Updating your schedule cleanly…');
    try {
      const res = await fetch('/api/guide/roadmap/replan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId: selectedSubjectId, force: true }),
      });
      if (res.ok) {
        await loadBootstrap(selectedSubjectId);
        setLockieState('thumbsup');
        setLockieBubble('Schedule refreshed — completed work stayed safe.');
      } else {
        setLockieState('concerned');
        setLockieBubble('Could not adapt schedule right now.');
      }
    } finally {
      setReplanning(false);
      setTimeout(() => {
        setLockieState('idle');
        setLockieBubble(null);
      }, 2800);
    }
  };

  const sendChatMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || chatBusy) return;
    setChatInput('');
    setChatBusy(true);
    setTab('chat');
    setLockieState('thinking');

    const userTurnId = `u-${Date.now()}`;
    const assistantTurnId = `a-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      { id: userTurnId, role: 'user', content: clean },
      { id: assistantTurnId, role: 'assistant', content: 'Thinking through your course notes…' },
    ]);

    const chatAbort = new AbortController();
    const timeoutTimer = window.setTimeout(() => chatAbort.abort('timeout'), 25000);
    try {
      const res = await fetch('/api/guide/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: chatAbort.signal,
        body: JSON.stringify({
          message: clean,
          subjectId: selectedSubjectId || null,
          conversationId,
          sessionKey: sessionKeyRef.current,
          requestId: userTurnId,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/event-stream')) {
        const jsonBody = await res.json().catch(() => null);
        const msg = jsonBody?.reply || jsonBody?.error || 'Lockie could not respond right now.';
        setLockieState('concerned');
        setTurns((prev) =>
          prev.map((t) =>
            t.id === assistantTurnId
              ? { ...t, content: msg, cards: Array.isArray(jsonBody?.cards) ? jsonBody.cards : [] }
              : t,
          ),
        );
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Stream unavailable.');
      const decoder = new TextDecoder();
      let buffer = '';
      let streamedText = '';
      const streamedCards: GuideCard[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const chunk of events) {
          const evMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (!evMatch || !dataMatch) continue;
          const evName = evMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]);
          if (evName === 'lockie_state' && payload.state) {
            setLockieState(payload.state as LockieState);
          } else if (evName === 'delta' && payload.text) {
            streamedText += payload.text;
            setTurns((prev) =>
              prev.map((t) => (t.id === assistantTurnId ? { ...t, content: streamedText } : t)),
            );
          } else if (evName === 'card') {
            streamedCards.push(payload as GuideCard);
          } else if (evName === 'done') {
            if (payload.conversationId) setConversationId(payload.conversationId);
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantTurnId
                  ? {
                      ...t,
                      id: payload.messageId || assistantTurnId,
                      content: streamedText || t.content,
                      cards: payload.cards ?? streamedCards,
                      citations: payload.citations ?? [],
                    }
                  : t,
              ),
            );
            setLockieState('idle');
          } else if (evName === 'error') {
            setLockieState('concerned');
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantTurnId ? { ...t, content: payload.message || 'Unable to reply.' } : t,
              ),
            );
          }
        }
      }
      if (!streamedText) {
        setLockieState('concerned');
        setTurns((prev) =>
          prev.map((t) =>
            t.id === assistantTurnId && t.content.includes('Thinking through your course notes')
              ? { ...t, content: 'That took a bit too long. Tap Retry or try again in a moment.' }
              : t,
          ),
        );
      }
    } catch (err) {
      setLockieState('concerned');
      const isTimeout = chatAbort.signal.aborted;
      setTurns((prev) =>
        prev.map((t) =>
          t.id === assistantTurnId
            ? {
                ...t,
                content: isTimeout
                  ? 'Request timed out after 25s. Please try asking again.'
                  : err instanceof Error
                    ? err.message
                    : 'Unable to reach Lockie right now.',
              }
            : t,
        ),
      );
    } finally {
      window.clearTimeout(timeoutTimer);
      setChatBusy(false);
    }
  };

  const handleFeedback = async (turn: ChatTurn, rating: 'up' | 'down') => {
    setTurns((prev) => prev.map((t) => (t.id === turn.id ? { ...t, feedbackSent: rating } : t)));
    await fetch('/api/guide/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messageId: /^[0-9a-f-]{36}$/i.test(turn.id) ? turn.id : undefined,
        conversationId,
        rating,
        reason: rating === 'down' ? 'Flagged by student in Guide workspace' : '',
      }),
    }).catch(() => {});
  };

  const nextPendingMission = useMemo(
    () => (data?.todayMissions ?? []).find((m) => m.status !== 'completed') ?? (data?.missions ?? []).find((m) => m.status !== 'completed') ?? null,
    [data],
  );

  const daysToExam = daysUntilDate(data?.nearestExam?.start_date);
  const groupedRoadmap = useMemo(() => {
    const map = new Map<string, GuideMission[]>();
    for (const m of data?.missions ?? []) {
      const list = map.get(m.scheduled_date) ?? [];
      list.push(m);
      map.set(m.scheduled_date, list);
    }
    return [...map.entries()];
  }, [data?.missions]);

  const firstName = studentDisplayName(profile).split(' ')[0] || 'there';

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Hero Band */}
        <section
          aria-label="Guide Mode welcome and exam focus"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
        >
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <Lockie
                state={lockieState}
                size={152}
                message={lockieBubble}
                isWorking={lockieState === 'working'}
                isSpeaking={lockieState === 'talking'}
                className="shrink-0"
              />
              <div className="space-y-2 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-[var(--text-2)]">
                  <span>Semester {profile.semester} · TAPMI BBA</span>
                  {data?.nearestExam ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--amber-soft-text)] font-mono tabular-nums">
                      {data.nearestExam.name} ·{' '}
                      {daysToExam === 0 ? 'Today' : `${daysToExam} day${daysToExam === 1 ? '' : 's'} left`}
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-[var(--text-2)]">
                      No exams scheduled yet
                    </span>
                  )}
                </div>

                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)]">
                  Hey {firstName}, let&apos;s lock in one clear step.
                </h1>

                <p className="text-sm text-[var(--text-2)] max-w-2xl">
                  {nextPendingMission
                    ? `Up next: ${nextPendingMission.title} (${nextPendingMission.estimated_minutes} min).`
                    : 'Check your roadmap, inspect a subject mindmap, or jump straight into course notes.'}
                </p>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1">
                  {nextPendingMission ? (
                    <button
                      type="button"
                      onClick={() => void handleCompleteMission(nextPendingMission)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] transition-colors"
                    >
                      <span>Lock in</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <Link
                      href="/subjects"
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] transition-colors"
                    >
                      <span>Lock in</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => setTab('chat')}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                  >
                    <MessageSquare className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                    <span>Ask {data?.persona.lockie_name || 'Lockie'}</span>
                  </button>
                </div>
              </div>
            </div>

            {data?.readiness && (
              <div className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-center sm:text-right">
                <div className="text-xs text-[var(--text-2)]">Subject readiness</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-text)]">
                  {data.readiness.readinessPercent}%
                </div>
                <div className="text-xs text-[var(--text-2)]">
                  {data.readiness.strongCount}/{data.readiness.totalTopics} topics strong
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Deterministic Notice if AI Paused */}
        {data && !data.ai.enabled && (
          <div role="status" className="flex items-start gap-2.5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3.5 text-xs text-[var(--text)]">
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-text)] mt-0.5" aria-hidden="true" />
            <div>
              <strong className="font-semibold">AI replies are paused right now.</strong>{' '}
              <span>{data.ai.message} Your study plan, daily missions, mindmap, and course materials stay active.</span>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3.5 text-xs text-[var(--danger-text)]">
            {error}
          </div>
        )}

        {/* Subject & Section Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Guide Mode sections" className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
            {[
              { key: 'missions', label: "Today's missions", Icon: Compass },
              { key: 'roadmap', label: 'Roadmap', Icon: Clock },
              { key: 'mindmap', label: 'Mindmap', Icon: MapIcon },
              { key: 'chat', label: 'Ask Lockie', Icon: Sparkles },
            ].map(({ key, label, Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setTab(key as typeof tab)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                    active ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {data && data.subjects.length > 0 && (
            <select
              aria-label="Choose subject"
              value={selectedSubjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)]"
            >
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Tab Panels */}
        {loading ? (
          <div className="h-48 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--text-2)]">
            Loading your study guide…
          </div>
        ) : tab === 'missions' ? (
          <section aria-label="Today's study missions" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--text)]">Today&apos;s missions</h2>
              <span className="text-xs text-[var(--text-2)] font-mono tabular-nums">
                {(data?.todayMissions ?? []).filter((m) => m.status === 'completed').length}/{(data?.todayMissions ?? []).length} completed
              </span>
            </div>

            {!data?.todayMissions?.length ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[var(--text)]">No approved study missions for this subject yet</p>
                <p className="text-xs text-[var(--text-2)]">
                  Explore course notes and chapters while your subject topic map is being prepared.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2">
                  <Link href="/subjects" className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line-strong)] px-3.5 text-xs font-semibold text-[var(--text)]">
                    Browse Subjects
                  </Link>
                  <Link href="/vault" className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line-strong)] px-3.5 text-xs font-semibold text-[var(--text)]">
                    Open The Vault
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {data.todayMissions.map((m) => {
                  const done = m.status === 'completed';
                  return (
                    <li
                      key={m.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-[var(--success)] shrink-0" aria-hidden="true" />
                          ) : (
                            <Circle className="h-4 w-4 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                          )}
                          <span className={`text-sm font-semibold ${done ? 'line-through text-[var(--text-2)]' : 'text-[var(--text)]'}`}>
                            {m.title}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)] pl-6">
                          <span className="capitalize">{m.mission_type}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{m.estimated_minutes} min</span>
                          {m.page_start && <span>· Slides/pp. {m.page_start}{m.page_end && m.page_end !== m.page_start ? `–${m.page_end}` : ''}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
                        {m.resource_id && (
                          <Link
                            href="/vault"
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                          >
                            <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                            <span>Source</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          disabled={done || completingId === m.id}
                          onClick={() => void handleCompleteMission(m)}
                          className={`inline-flex min-h-10 items-center rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                            done
                              ? 'border border-[var(--border)] text-[var(--text-2)] opacity-70'
                              : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent-hover)] hover:text-white'
                          }`}
                        >
                          {done ? 'Done' : completingId === m.id ? 'Saving…' : 'Mark complete'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : tab === 'roadmap' ? (
          <section aria-label="Study roadmap" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text)]">Exam roadmap</h2>
                <p className="text-xs text-[var(--text-2)]">
                  Deterministic schedule respecting prerequisites, weightage, and healthy daily limits (plan v{data?.plan?.version ?? 1}).
                </p>
              </div>
              <button
                type="button"
                disabled={replanning || !selectedSubjectId}
                onClick={() => void handleReplan()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${replanning ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Adapt schedule</span>
              </button>
            </div>

            {groupedRoadmap.length === 0 ? (
              <p className="text-sm text-[var(--text-2)]">No scheduled roadmap blocks for this subject yet.</p>
            ) : (
              <div className="space-y-4">
                {groupedRoadmap.map(([dateKey, items]) => (
                  <div key={dateKey} className="space-y-1.5">
                    <div className="text-xs font-semibold font-mono text-[var(--accent-text)]">{dateKey}</div>
                    <ul className="space-y-1.5">
                      {items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs">
                          <span className={item.status === 'completed' ? 'line-through text-[var(--text-2)]' : 'font-medium text-[var(--text)]'}>
                            {item.title}
                          </span>
                          <span className="shrink-0 font-mono text-[var(--text-2)] tabular-nums">
                            {item.estimated_minutes}m · {item.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : tab === 'mindmap' ? (
          <MindmapView
            subjectName={data?.activeSubject?.name || 'Subject'}
            subjectSlug={data?.activeSubject?.slug}
            nodes={mindmapData?.nodes ?? []}
            edges={mindmapData?.edges ?? []}
            exportAllowed={mindmapData?.exportAllowed ?? false}
            studentWatermark={mindmapData?.studentWatermark ?? 'tapmi-lockd.in'}
            onStartMissionTopic={(topic) => {
              setTab('chat');
              void sendChatMessage(`Help me lock in "${topic.title}". Where should I start?`);
            }}
          />
        ) : (
          <section aria-label="Lockie AI Tutor" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--text)]">Ask {data?.persona.lockie_name || 'Lockie'}</h2>
              <button
                type="button"
                disabled={chatBusy}
                onClick={() => void sendChatMessage('Skip any questions — pick my best next mission right now.')}
                className="inline-flex min-h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
              >
                Skip / you decide
              </button>
            </div>

            {turns.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {[
                  'What should I focus on today?',
                  'Summarize key exam traps from my notes',
                  'Adapt my plan for 2 hours/day',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={chatBusy}
                    onClick={() => void sendChatMessage(prompt)}
                    className="inline-flex min-h-10 items-center rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {turns.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-2xl p-4 space-y-3 ${
                    t.role === 'user'
                      ? 'ml-auto max-w-xl bg-[var(--accent-soft)] text-[var(--text)]'
                      : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]'
                  }`}
                >
                  {t.role === 'user' ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{t.content}</p>
                  ) : (
                    <GuideMarkdown content={t.content} />
                  )}

                  {t.citations && t.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {t.citations.map((c, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs text-[var(--accent-text)]">
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span>{c.label}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {t.cards && t.cards.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {t.cards.map((card, i) => (
                        <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--accent-text)] uppercase">{card.type}</span>
                            {card.type === 'upgrade' && <Lock className="h-3.5 w-3.5 text-[var(--amber-soft-text)]" aria-hidden="true" />}
                          </div>
                          <div className="text-sm font-semibold text-[var(--text)]">{card.title}</div>
                          {card.subtitle && <p className="text-xs text-[var(--text-2)]">{card.subtitle}</p>}
                          {card.href && (
                            <Link href={card.href} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline">
                              <span>{card.actionLabel || 'Open'}</span>
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {t.role === 'assistant' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        aria-label="Helpful reply"
                        onClick={() => void handleFeedback(t, 'up')}
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs ${
                          t.feedbackSent === 'up' ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Helpful</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Needs improvement"
                        onClick={() => void handleFeedback(t, 'down')}
                        className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs ${
                          t.feedbackSent === 'down' ? 'bg-[var(--danger-soft)] text-[var(--danger-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
                        }`}
                      >
                        <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Needs work</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage(chatInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                aria-label="Ask Lockie a study question"
                placeholder="Ask Lockie to explain a concept, check readiness, or adjust today's plan…"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={chatBusy}
                className="min-h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-2)]"
              />
              <button
                type="submit"
                disabled={chatBusy || !chatInput.trim()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>Send</span>
              </button>
            </form>
          </section>
        )}

        {/* Quick links keeping Vault, Rescue Kit, Quiz & Battle Arena accessible */}
        <TopicDepthPanel
          topicId={nextPendingMission?.topic_id ?? mindmapData?.nodes?.[0]?.id ?? null}
          topicTitle={nextPendingMission?.title ?? mindmapData?.nodes?.[0]?.title ?? null}
          rescueKit={data?.rescueKit ?? null}
        />

        <MistakeNotebookPanel />

        <NudgeAndInsightsPanel />

        <section aria-label="Study tools and recent progress" className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
            <h2 className="text-sm font-bold text-[var(--text)]">Recent Guide progress</h2>
            {!data?.recentActivity?.length ? (
              <p className="text-xs text-[var(--text-2)]">Complete a mission or ask Lockie to start logging your study progress.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {data.recentActivity.map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-2 text-[var(--text-2)]">
                    <span className="truncate text-[var(--text)]">{ev.summary || ev.action}</span>
                    <span className="shrink-0 font-mono">{new Date(ev.created_at).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-[var(--text)]">Practice &amp; course tools</h2>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <Link href="/vault" className="flex min-h-10 items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)] hover:border-[var(--accent)]">
                <span>The Vault</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </Link>
              <Link href="/rescue-kit" className="flex min-h-10 items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)] hover:border-[var(--accent)]">
                <span>Rescue Kit</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </Link>
              <Link href="/quiz" className="flex min-h-10 items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)] hover:border-[var(--accent)]">
                <span>Quiz Arena</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </Link>
              <Link href="/arena" className="flex min-h-10 items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)] hover:border-[var(--accent)]">
                <span>Battle Arena</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
