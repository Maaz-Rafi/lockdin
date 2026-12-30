'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import Link from 'next/link';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileText,
  ChevronDown,
  History,
  LayoutList,
  Map as MapIcon,
  MessageSquare,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LivePresencePill } from '@/components/updates/StudentPresence';
import { PageShell } from '@/components/layout/PageShell';
import { SourcesExpander } from '@/components/guide/SourcesExpander';
import { DocumentViewer } from '@/components/learning/LazyDocumentViewer';
import { defaultTTSProvider } from '@/lib/guide/tts';
import { Lockie, type LockieState } from './Lockie';
import { TypewriterText } from './TypewriterText';
import { GuideMarkdown } from './GuideMarkdown';
import { askLockie } from './live-reply';
import { AcademicPaperCard } from './AcademicPaperCard';
import {
  BiteCard,
  FeedbackCard,
  FlashcardsCard,
  FullPrepCard,
  MarkingCard,
  QuickCheckCard,
  RescueCard,
  ResultCard,
  TopicRatingCard,
  TrickCard,
  VideosCard,
} from './LockieCards';
import { QuestionInputEngine, type StructuredQuestionSpec } from './QuestionInputEngine';
import { MindmapView, type MindmapEdgeData, type MindmapTopicNode } from './MindmapView';
import { MistakeNotebookPanel } from './MistakeNotebookPanel';
import { NudgeAndInsightsPanel } from './NudgeAndInsightsPanel';
import { SamplePaperView } from './SamplePaperView';
import { LastPointsView } from './LastPointsView';

interface SubjectSummary {
  id: string;
  name: string;
  code: string;
  slug: string;
  semester: number;
}

interface ExamSummary {
  id: string;
  name: string;
  exam_type: string;
  start_date: string;
  daysRemaining: number | null;
}

interface SessionCard {
  type:
    | 'exam_banner'
    | 'scope_chapters'
    | 'full_prep'
    | 'concept'
    | 'question'
    | 'quick_check'
    | 'topic_rating'
    | 'rescue'
    | 'videos'
    | 'flashcards'
    | 'trick'
    | 'feedback'
    | 'progress'
    | 'break_reminder'
    | 'summary'
    | 'upgrade';
  title: string;
  subtitle?: string;
  body?: string;
  badge?: string;
  data?: Record<string, unknown>;
}

interface SessionChip {
  id: string;
  label: string;
  action: string;
  payload?: Record<string, unknown>;
  variant?: 'primary' | 'secondary' | 'ghost';
}

interface SessionCitation {
  resourceId: string;
  title: string;
  label: string;
  pageNumber?: number | null;
}

interface SessionTurn {
  id: string;
  speaker: 'lockie' | 'student';
  stage: string;
  content: string;
  cards?: SessionCard[];
  citations?: SessionCitation[];
  chips?: SessionChip[];
  lockie_state?: string;
  turn_index: number;
}

interface SessionRecord {
  id: string;
  exam_id: string | null;
  subject_id: string | null;
  exam_type?: 'mid_sem' | 'end_sem' | 'general';
  status: 'active' | 'paused_for_day' | 'completed' | 'abandoned';
  current_stage: string;
  current_chapter_id: string | null;
  current_topic_id: string | null;
  state: Record<string, unknown>;
}

interface QuestionPayload {
  questionId: string;
  topicId?: string | null;
  topicTitle?: string;
  questionType: 'mcq' | 'numeric' | 'short_answer' | 'step_math';
  prompt: string;
  options?: string[];
  sourceLabel?: string;
  /** What a written answer is marked out of. */
  marks?: number;
  index: number;
  total: number;
}

interface ChapterSummary {
  id: string;
  unitNumber: number;
  name: string;
  completed: boolean;
}

interface BootstrapState {
  student: { id: string; firstName: string; semester: number; semesterName?: string | null };
  persona: { lockie_name: string; tone_dial: string };
  ai: { enabled: boolean; message: string | null };
  entitlement: { allowed: boolean; remainingDaily?: number | null; reason?: string };
  /** Set only for a student without LOCKD+: one session, on one chapter they pick once. */
  free?: { canPick: boolean; sessionId: string | null; chapterName: string } | null;
  subjects: SubjectSummary[];
  chaptersBySubject?: Record<string, ChapterSummary[]>;
  resumeChapterName?: string | null;
  activeSubject: SubjectSummary | null;
  subjectProgress: {
    completionPercent: number;
    completedItems: number;
    totalItems: number;
    readinessPercent: number | null;
  } | null;
  exams: ExamSummary[];
  nearestExam: ExamSummary | null;
  activeSession: SessionRecord | null;
  turns: SessionTurn[];
  dueMistakesCount: number;
  rescueKit?: { status?: string; available?: boolean; isOpen?: boolean } | null;
}

interface PlanMissionItem {
  id: string;
  topic_id: string;
  mission_type: string;
  title: string;
  scheduled_date: string;
  estimated_minutes: number;
  status: string;
}

interface DescriptiveDaySummary {
  date: string;
  dayNumber: number;
  totalDays: number;
  dayLabel: string;
  daysRemaining: number | null;
  totalMinutes: number;
  dayGoal: string;
  isBufferOrSampleDay: boolean;
  blocks: Array<{
    id: string;
    topic_id: string | null;
    blockType: string;
    title: string;
    goal: string;
    measurableOutcome: string;
    estimatedMinutes: number;
    status: string;
  }>;
}

function makeRequestId(prefix: string) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The next step stands out; the other kinds of help stay one tap away instead of crowding the chat. */
function TurnChips({
  chips,
  busy,
  onRun,
}: {
  chips: SessionChip[];
  busy: boolean;
  onRun: (action: string, payload?: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  const main = chips.filter((c) => c.variant !== 'ghost');
  const extra = chips.filter((c) => c.variant === 'ghost');
  const tuck = main.length > 0 && extra.length > 2;
  const renderChip = (chip: SessionChip) => (
    <button
      key={chip.id}
      type="button"
      disabled={busy}
      onClick={() => onRun(chip.action, chip.payload)}
      className={`motion-press inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold disabled:opacity-50 ${
        chip.variant === 'primary'
          ? 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]'
          : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]'
      }`}
    >
      {chip.label}
    </button>
  );
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        {main.map(renderChip)}
        {!tuck && extra.map(renderChip)}
        {tuck && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[var(--accent-text)] hover:underline"
          >
            {open ? 'Less' : 'More help'}
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {tuck && open && <div className="motion-enter flex flex-wrap gap-2">{extra.map(renderChip)}</div>}
    </div>
  );
}

const WAITING_LINES = [
  'Lockie is cooking 👨‍🍳',
  'Turning textbook language into human language 📖➡️🗣️',
  'Finding an example that is not about widgets 🏭',
  'Still cooking, this one is going to be good 🔥',
];

function WaitingLine() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setI((n) => Math.min(n + 1, WAITING_LINES.length - 1)), 5000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-[var(--text-2)]">
      <RefreshCw className="h-4 w-4 animate-spin text-[var(--accent)] motion-reduce:animate-none" aria-hidden="true" />
      {WAITING_LINES[i]}
    </div>
  );
}

export function LockieSessionChat({
  initialSubjectId,
  initialChapterId,
  initialSessionId,
}: {
  initialSubjectId?: string;
  initialChapterId?: string;
  initialSessionId?: string;
} = {}) {
  const [boot, setBoot] = useState<BootstrapState | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(initialSubjectId || '');
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [lockieState, setLockieState] = useState<LockieState>('greeting');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  /** What the student just sent, and what Lockie has written so far, until the finished turn arrives. */
  const [mine, setMine] = useState('');
  const [draft, setDraft] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  const [composer, setComposer] = useState('');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [storyStep, setStoryStep] = useState<
    'resume_check' | 'pick_subject' | 'pick_exam' | 'pick_chapter' | 'confirm_chapter' | null
  >('pick_subject');
  const [freeChapterId, setFreeChapterId] = useState('');
  const [storySubjectId, setStorySubjectId] = useState<string>('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'roadmap' | 'mindmap' | 'exam_prep' | 'mistakes' | 'insights' | 'history'>('overview');
  const [sessionHistory, setSessionHistory] = useState<Array<{
    id: string;
    subject_id: string | null;
    subject_code: string;
    subject_name: string;
    chapter_title: string;
    active_topic_title: string;
    current_stage: string;
    status: string;
    last_activity_at: string;
    expires_at: string;
  }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [planItems, setPlanItems] = useState<PlanMissionItem[]>([]);
  const [descriptiveDays, setDescriptiveDays] = useState<DescriptiveDaySummary[]>([]);
  const [whyThisPlan, setWhyThisPlan] = useState('');
  const [mindmapData, setMindmapData] = useState<{
    isLiveFallback?: boolean;
    chapters?: Array<{ id: string; unit_number: number; name: string }>;
    nodes?: MindmapTopicNode[];
    edges?: MindmapEdgeData[];
  } | null>(null);

  const [viewerDoc, setViewerDoc] = useState<{ resourceId: string; pageNumber: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const latestTurnRef = useRef<HTMLDivElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const applyBootstrapPayload = useCallback((data: BootstrapState) => {
    setBoot(data);
    setSelectedSubjectId(data.activeSubject?.id ?? '');
    setSession(data.activeSession);
    setTurns(data.turns ?? []);
    const restoredChapters = Array.isArray(data.activeSession?.state?.selectedChapterIds)
      ? (data.activeSession.state.selectedChapterIds as string[])
      : [];
    setSelectedChapters(restoredChapters);
    if (data.activeSession?.status === 'paused_for_day') {
      setLockieState('sleeping');
      setStoryStep('resume_check');
    } else if (data.activeSession && (data.turns?.length ?? 0) > 0) {
      const last = data.turns?.[data.turns.length - 1];
      setLockieState((last?.lockie_state as LockieState) || 'talking');
      setStoryStep(null);
    } else {
      setLockieState('greeting');
      setStoryStep('pick_subject');
    }
  }, []);

  const loadBootstrap = useCallback(
    async (subjectOverride?: string) => {
      setLoading(true);
      setErrorBanner('');
      try {
        const qs = `?fresh=1${subjectOverride ? `&subjectId=${encodeURIComponent(subjectOverride)}` : ''}`;
        const res = await fetch(`/api/guide/session/bootstrap${qs}`, { cache: 'no-store' });
        const data = (await res.json()) as BootstrapState & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Could not load Lockie Session.');
        applyBootstrapPayload(data);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to reach Lockie right now.');
      } finally {
        setLoading(false);
      }
    },
    [applyBootstrapPayload],
  );

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (initialSubjectId) params.set('subjectId', initialSubjectId);
    // Only a link to one saved chat opens that chat. Every other visit starts a new one.
    if (initialSessionId) params.set('sessionId', initialSessionId);
    else params.set('fresh', '1');
    fetch(`/api/guide/session/bootstrap?${params}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = (await res.json()) as BootstrapState & { error?: string };
        if (!active) return;
        if (!res.ok) throw new Error(data.error || 'Could not load Lockie Session.');
        applyBootstrapPayload(data);
        if (data.free && initialChapterId && !data.activeSession) {
          // The one free chapter is never spent by a link. The student says yes first.
          const subjectId = Object.entries(data.chaptersBySubject ?? {}).find(([, list]) => list.some((c) => c.id === initialChapterId))?.[0];
          if (data.free.canPick && subjectId) {
            setStorySubjectId(subjectId);
            setFreeChapterId(initialChapterId);
            setStoryStep('confirm_chapter');
          }
        } else if (initialChapterId && !data.activeSession) {
          void fetch('/api/guide/session/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subjectId: initialSubjectId || data.activeSubject?.id || null,
              chapterId: initialChapterId,
              forceNew: true,
              requestId: makeRequestId('deep'),
            }),
          })
            .then(async (r) => {
              const body = await r.json().catch(() => null);
              if (!r.ok && r.status !== 402) throw new Error(body?.error || 'I could not open that chapter.');
              return body;
            })
            .then((started) => {
              if (!active || !started?.session) return;
              setSession(started.session);
              setTurns(started.turns ?? []);
              setStoryStep(null);
              // A refresh should not open this chapter as yet another new chat.
              window.history.replaceState(null, '', '/guide');
            })
            .catch((err) => {
              if (active) setErrorBanner(err instanceof Error ? err.message : 'I could not open that chapter.');
            });
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorBanner(err instanceof Error ? err.message : 'Unable to reach Lockie right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      defaultTTSProvider.stop();
    };
  }, [applyBootstrapPayload, initialSubjectId, initialChapterId, initialSessionId]);

  useEffect(() => {
    // Show where the new reply begins, so a long lesson is read from its first line.
    if (busy) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    else latestTurnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [turns.length, busy]);

  const activeSubject = useMemo(
    () => boot?.subjects.find((s) => s.id === (session?.subject_id || selectedSubjectId)) ?? boot?.activeSubject ?? null,
    [boot, session, selectedSubjectId],
  );

  const loadDrawerExtras = useCallback(
    async (tabToLoad: 'roadmap' | 'mindmap') => {
      if (!session?.id) return;
      try {
        if (tabToLoad === 'roadmap') {
          const res = await fetch(`/api/guide/session/${encodeURIComponent(session.id)}/plan`);
          if (res.ok) {
            const payload = await res.json();
            setPlanItems(payload.items ?? []);
            setDescriptiveDays(payload.descriptiveSchedule?.days ?? []);
            setWhyThisPlan(payload.descriptiveSchedule?.whyThisPlan ?? '');
          }
        } else if (tabToLoad === 'mindmap') {
          const res = await fetch(`/api/guide/session/${encodeURIComponent(session.id)}/map`);
          if (res.ok) {
            const payload = await res.json();
            setMindmapData(payload);
          }
        }
      } catch {
        // Secondary drawer
      }
    },
    [session],
  );

  const loadSessionHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/guide/sessions', { cache: 'no-store' });
      const payload = await res.json().catch(() => null);
      if (res.ok && Array.isArray(payload?.sessions)) {
        setSessionHistory(payload.sessions);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const resumeSavedSession = useCallback(async (targetId: string, status: string) => {
    if (busy) return;
    setBusy(true);
    setErrorBanner('');
    try {
      const endpoint =
        status === 'paused_for_day'
          ? `/api/guide/session/${encodeURIComponent(targetId)}/resume`
          : `/api/guide/session/${encodeURIComponent(targetId)}`;
      const res = await fetch(endpoint, {
        method: status === 'paused_for_day' ? 'POST' : 'GET',
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data?.session) throw new Error(data?.error || 'Could not reopen session.');
      setSession(data.session);
      setTurns(data.turns ?? []);
      if (data.session.subject_id) setSelectedSubjectId(data.session.subject_id);
      setStoryStep(null);
      setDrawerOpen(false);
      setLockieState('greeting');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not resume selected session.');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  /** Deleting the free chat does not give the free session back. */
  const forgetFree = useCallback((deletedId: string) => {
    setBoot((prev) => (prev?.free?.sessionId === deletedId ? { ...prev, free: { ...prev.free, sessionId: null } } : prev));
  }, []);

  const deleteHistoryItem = useCallback(async (targetId: string) => {
    const res = await fetch(`/api/guide/session/${encodeURIComponent(targetId)}`, { method: 'DELETE' });
    if (res.ok) {
      setSessionHistory((prev) => prev.filter((item) => item.id !== targetId));
      forgetFree(targetId);
      if (session?.id === targetId) {
        setSession(null);
        setTurns([]);
        setStoryStep('pick_subject');
      }
    }
  }, [session?.id, forgetFree]);

  const startSession = useCallback(
    async (
      opts: {
        examId?: string | null;
        subjectId?: string | null;
        chapterId?: string | null;
        examType?: 'mid_sem' | 'end_sem' | 'general';
        confirmFree?: boolean;
      } = {},
    ) => {
      if (busy) return;
      setBusy(true);
      setErrorBanner('');
      setLockieState('working');
      try {
        const res = await fetch('/api/guide/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            examId: opts.examId ?? null,
            subjectId: opts.subjectId ?? selectedSubjectId ?? null,
            chapterId: opts.chapterId ?? null,
            examType: opts.examType,
            confirmFree: opts.confirmFree,
            forceNew: true,
            requestId: makeRequestId('start'),
          }),
        });
        const json = await res.json();
        if (res.status === 402 && json.card) {
          setLockieState('concerned');
          setStoryStep(null);
          setTurns((prev) => [
            ...prev,
            {
              id: makeRequestId('upgrade'),
              speaker: 'lockie',
              stage: 'upgrade',
              content: 'Hold up, small plot twist 😬',
              chips: [{ id: 'blocked-back', label: '← Back to subjects', action: 'new_session', variant: 'secondary' as const }],
              cards: [json.card],
              turn_index: prev.length,
            },
          ]);
          return;
        }
        if (!res.ok) throw new Error(json.error || 'Could not start session.');
        setSession(json.session);
        setTurns(json.turns ?? []);
        setStoryStep(null);
        if (json.session.state?.freeChapterId) {
          const free = { canPick: false, sessionId: String(json.session.id), chapterName: String(json.session.state.freeChapterName) };
          setBoot((prev) => (prev?.free ? { ...prev, free } : prev));
          window.history.replaceState(null, '', '/guide');
        }
        const last = json.turns?.[json.turns.length - 1];
        setLockieState((last?.lockie_state as LockieState) || 'greeting');
        return json.session.id as string;
      } catch (err) {
        setLockieState('concerned');
        setErrorBanner(err instanceof Error ? err.message : 'Something slipped — please retry.');
      } finally {
        setBusy(false);
      }
    },
    [busy, selectedSubjectId],
  );

  const runAction = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      if (action === 'resume_session' && session?.id) {
        setBusy(true);
        try {
          const res = await fetch(`/api/guide/session/${encodeURIComponent(session.id)}/resume`, {
            method: 'POST',
          });
          const data = await res.json();
          if (res.ok) {
            setSession(data.session);
            setTurns(data.turns ?? []);
            setStoryStep(null);
            setLockieState('greeting');
          }
        } finally {
          setBusy(false);
        }
        return;
      }

      if (action === 'switch_subject' || action === 'new_session') {
        if (session?.id && !busy) {
          try {
            await fetch(`/api/guide/session/${encodeURIComponent(session.id)}/action`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'switch_subject', requestId: makeRequestId('sw') }),
            });
          } catch {
            // Proceed cleanly
          }
        }
        setSession(null);
        setTurns([]);
        setSelectedChapters([]);
        setStoryStep('pick_subject');
        setLockieState('greeting');
        return;
      }

    if (action === 'open_sample_paper') {
      setDrawerOpen(true);
      setDrawerTab('exam_prep');
      return;
    }

    if (!session?.id || busy) return;
    setBusy(true);
    setErrorBanner('');
    setLockieState('thinking');

    try {
      const mergedPayload =
        action === 'set_scope' && selectedChapters.length > 0
          ? { ...payload, chapterIds: selectedChapters }
          : payload;

      const json = await askLockie(
        `/api/guide/session/${encodeURIComponent(session.id)}/action`,
        { action, payload: mergedPayload, requestId: makeRequestId('act') },
        'Action could not complete. Try again.',
        setDraft,
      );
      if (json.session) setSession(json.session);
      if (json.turn) {
        setTurns((prev) => [...prev, ...(json.studentTurn ? [json.studentTurn] : []), json.turn]);
        setLockieState((json.turn.lockie_state as LockieState) || 'talking');
      } else if (json.lockieTurn) {
        setTurns((prev) => [...prev, ...(json.studentTurn ? [json.studentTurn] : []), json.lockieTurn]);
        setLockieState((json.lockieTurn.lockie_state as LockieState) || 'talking');
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('lockdin-progress-updated'));
      }
    } catch (err) {
      setLockieState('concerned');
      setErrorBanner(err instanceof Error ? err.message : 'Lockie hit a snag. Please tap retry.');
    } finally {
      setDraft('');
      setBusy(false);
    }
  }, [busy, selectedChapters, session]);

  const submitAnswer = async (question: QuestionPayload, studentAnswer: unknown) => {
    if (!session?.id || busy) return;
    setBusy(true);
    setErrorBanner('');
    setLockieState('thinking');
    try {
      const res = await fetch(`/api/guide/session/${encodeURIComponent(session.id)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answer: studentAnswer,
          questionId: question.questionId,
          requestId: makeRequestId('ans'),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Answer check could not complete cleanly.');
      if (json.session) setSession(json.session);
      setTurns((prev) => [
        ...prev,
        ...(json.studentTurn ? [json.studentTurn] : []),
        ...(json.lockieTurn ? [json.lockieTurn] : []),
      ]);
      if (json.lockieTurn?.lockie_state) {
        setLockieState(json.lockieTurn.lockie_state as LockieState);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('lockdin-progress-updated'));
      }
    } catch (err) {
      setLockieState('concerned');
      setErrorBanner(err instanceof Error ? err.message : 'Could not grade right now. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const sendFreeMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = composer.trim();
    if (!clean || busy) return;

    if (!session?.id || storyStep !== null) {
      const lower = clean.toLowerCase();
      const matchedSubject =
        boot?.subjects.find(
          (s) => s.code.toLowerCase() === lower || s.name.toLowerCase().includes(lower),
        ) ?? null;
      let matchedChapterId: string | null = null;
      let matchedChapterSubId: string | null = matchedSubject?.id ?? null;
      if (boot?.chaptersBySubject) {
        for (const [subId, chs] of Object.entries(boot.chaptersBySubject)) {
          const hit = chs.find((c) => c.name.toLowerCase().includes(lower));
          if (hit) {
            matchedChapterId = hit.id;
            matchedChapterSubId = subId;
            break;
          }
        }
      }
      setComposer('');
      const startedId = await startSession({
        subjectId: matchedChapterSubId || selectedSubjectId || null,
        chapterId: matchedChapterId,
      });
      // Not a subject or chapter name, so it was a question. Answer it instead of dropping it.
      if (startedId && !matchedChapterSubId) await sendMessageTo(startedId, clean);
      return;
    }

    setComposer('');
    await sendMessageTo(session.id, clean);
  };

  const sendMessageTo = async (sessionId: string, message: string) => {
    setBusy(true);
    setErrorBanner('');
    setLockieState('thinking');
    setMine(message);
    try {
      const json = await askLockie(
        `/api/guide/session/${encodeURIComponent(sessionId)}/respond`,
        { message, requestId: makeRequestId('msg') },
        'Could not reach Lockie right now.',
        setDraft,
      );
      if (json.session) setSession(json.session);
      setTurns((prev) => [
        ...prev,
        json.studentTurn ?? { id: makeRequestId('mine'), speaker: 'student', stage: '', content: message, turn_index: prev.length },
        ...(json.lockieTurn ? [json.lockieTurn] : []),
      ]);
      setLockieState((json.lockieTurn?.lockie_state as LockieState) || 'talking');
    } catch (err) {
      setLockieState('concerned');
      setErrorBanner(err instanceof Error ? err.message : 'That took too long. Tap Send to try again.');
      // What they typed is never lost.
      setComposer((typed) => typed || message);
    } finally {
      setMine('');
      setDraft('');
      setBusy(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!session?.id || busy) return;
    setConfirmDeleteId(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/guide/session/${encodeURIComponent(session.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        forgetFree(session.id);
        setSession(null);
        setTurns([]);
        setStoryStep('pick_subject');
        setDrawerOpen(false);
        setLockieState('greeting');
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleSpeakTurn = (turn: SessionTurn) => {
    if (speakingTurnId === turn.id) {
      defaultTTSProvider.stop();
      setSpeakingTurnId(null);
      return;
    }
    setSpeakingTurnId(turn.id);
    const fullText = [turn.content, ...(turn.cards?.map((c) => c.body || c.title) ?? [])].join('. ');
    defaultTTSProvider.speak(fullText, {
      onEnd: () => setSpeakingTurnId(null),
      onError: () => setSpeakingTurnId(null),
    });
  };

  const mindmapFlowNodes = useMemo<MindmapTopicNode[]>(() => {
    return mindmapData?.nodes ?? [];
  }, [mindmapData]);

  const mindmapEdges = useMemo<MindmapEdgeData[]>(() => {
    return mindmapData?.edges ?? [];
  }, [mindmapData]);

  // Only the question the server is waiting on can be answered; older ones stay readable.
  const activeCheck = session?.state?.activeCheck as { questionId?: string } | undefined;
  const openQuestionId = activeCheck?.questionId ?? null;

  const latestLockieTurnId = useMemo(() => {
    const rev = [...turns].reverse().find((t) => t.speaker === 'lockie');
    return rev?.id ?? null;
  }, [turns]);

  const orderedSubjects = useMemo(() => {
    const subs = boot?.subjects ?? [];
    const exams = boot?.exams ?? [];
    const findExamForSubject = (sub: SubjectSummary) => {
      const code = sub.code.toLowerCase();
      const nameWords = sub.name
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      return (
        exams.find((ex) => {
          const eName = ex.name.toLowerCase();
          return eName.includes(code) || nameWords.some((w) => eName.includes(w));
        }) ??
        boot?.nearestExam ??
        null
      );
    };
    return subs
      .map((sub) => ({
        subject: sub,
        exam: findExamForSubject(sub),
      }))
      .sort((a, b) => {
        const ad = a.exam?.daysRemaining ?? 999;
        const bd = b.exam?.daysRemaining ?? 999;
        return ad - bd;
      });
  }, [boot]);

  const storySubject = useMemo(
    () =>
      boot?.subjects.find((s) => s.id === (storySubjectId || selectedSubjectId)) ??
      orderedSubjects[0]?.subject ??
      activeSubject ??
      null,
    [boot, storySubjectId, selectedSubjectId, orderedSubjects, activeSubject],
  );

  const storySubjectExam = useMemo(() => {
    if (!storySubject) return boot?.nearestExam ?? null;
    return orderedSubjects.find((o) => o.subject.id === storySubject.id)?.exam ?? boot?.nearestExam ?? null;
  }, [storySubject, orderedSubjects, boot?.nearestExam]);

  // A refused start has no session, only Lockie's card saying why, and that card must be shown.
  const isStoryView = Boolean(!loading && (turns.length === 0 || storyStep !== null));
  const free = boot?.free ?? null;
  // The free session is used: Guide Home offers that one chapter again, and LOCKD+ for the rest.
  const freeUsed = Boolean(free && !free.canPick && storyStep !== 'resume_check');
  const freeChapters = storySubject ? boot?.chaptersBySubject?.[storySubject.id] ?? [] : [];
  const freeChapter = freeChapters.find((c) => c.id === freeChapterId) ?? null;
  const pickSubject = useCallback((subjectId: string) => {
    setStorySubjectId(subjectId);
    setSelectedSubjectId(subjectId);
    setStoryStep(free ? 'pick_chapter' : 'pick_exam');
  }, [free]);

  const storyActions = useMemo<Array<{ key: string; label: string; note?: string; primary?: boolean; run: () => void }>>(() => {
    if (!isStoryView || busy || !boot) return [];
    const firstName = boot.student?.firstName || 'there';

    if (storyStep === 'resume_check' && session) {
      const resumeName = boot.resumeChapterName || activeSubject?.name || 'your study spot';
      return [
        {
          key: '1',
          label: `Continue ${resumeName}`,
          primary: true,
          run: () => void runAction('resume_session'),
        },
        {
          key: '2',
          label: 'Something else',
          run: () => {
            setStoryStep('pick_subject');
            setLockieState('greeting');
          },
        },
      ];
    }

    if (freeUsed) {
      return free?.sessionId
        ? [{ key: '1', label: `Continue ${free.chapterName}`, primary: true, run: () => void startSession({ subjectId: null }) }]
        : [];
    }

    if (storyStep === 'pick_chapter') {
      return freeChapters.slice(0, 4).map((chapter, idx) => ({
        key: String(idx + 1),
        label: chapter.name,
        run: () => {
          setFreeChapterId(chapter.id);
          setStoryStep('confirm_chapter');
        },
      }));
    }

    if (storyStep === 'confirm_chapter' && freeChapter && storySubject) {
      return [
        {
          key: '1',
          label: 'Yes, start this one 🚀',
          primary: true,
          run: () => void startSession({ subjectId: storySubject.id, chapterId: freeChapter.id, confirmFree: true }),
        },
        { key: '2', label: 'Pick another chapter', run: () => setStoryStep('pick_chapter') },
      ];
    }

    if (storyStep === 'pick_subject') {
      const topSubjects = orderedSubjects.slice(0, 4).map((entry, idx) => ({
        key: String(idx + 1),
        label: `${entry.subject.code} · ${entry.subject.name}`,
        primary: idx === 0,
        run: () => pickSubject(entry.subject.id),
      }));
      return topSubjects;
    }

    if (storyStep === 'pick_exam' && storySubject) {
      const examFor = (type: 'mid_sem' | 'end_sem') =>
        (storySubjectExam?.exam_type === type ? storySubjectExam : boot.exams?.find((e) => e.exam_type === type)) ?? null;
      const pick = (examType: 'mid_sem' | 'end_sem' | 'general', examId: string | null) =>
        void startSession({ subjectId: storySubject.id, examId, examType });
      const choice = (key: string, type: 'mid_sem' | 'end_sem', name: string) => {
        const exam = examFor(type);
        const days = exam?.daysRemaining;
        return {
          key,
          label: name,
          note: days === 0 ? 'Today!! Deep breath 😮‍💨' : days ? `${days} day${days === 1 ? '' : 's'} to go ⏳` : 'Only its own syllabus, nothing extra',
          primary: type === (storySubjectExam?.exam_type === 'mid_sem' ? 'mid_sem' : 'end_sem'),
          run: () => pick(type, exam?.id ?? null),
        };
      };
      return [
        choice('1', 'mid_sem', 'Mid-Sem 🌗'),
        choice('2', 'end_sem', 'End-Sem 🌕'),
        {
          key: '3',
          label: 'Just revising 🧘',
          note: 'The whole subject, no exam in mind',
          run: () => pick('general', null),
        },
      ];
    }

    return [
      {
        key: '1',
        label: `Hey ${firstName} — Start studying`,
        primary: true,
        run: () => void startSession({ subjectId: storySubject?.id ?? null }),
      },
    ];
  }, [
    isStoryView,
    busy,
    boot,
    storyStep,
    session,
    activeSubject,
    orderedSubjects,
    storySubject,
    storySubjectExam,
    runAction,
    startSession,
    free,
    freeUsed,
    freeChapters,
    freeChapter,
    pickSubject,
  ]);

  useEffect(() => {
    if (!isStoryView || drawerOpen || viewerDoc || storyActions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        const hit = storyActions[Number(e.key) - 1];
        if (hit) {
          e.preventDefault();
          hit.run();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStoryView, drawerOpen, viewerDoc, storyActions]);

  return (
    <PageShell fill>
      <div className="flex min-h-0 w-full flex-1 flex-col">
        {/* Clean compact session header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-bold text-[var(--text)]">
                  {boot?.persona?.lockie_name || 'Lockie'} Session
                </h1>
                {boot?.nearestExam && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--on-accent-soft)]">
                    <CalendarClock className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                    <span className="hidden sm:inline">{boot.nearestExam.name} · </span>
                    {boot.nearestExam.daysRemaining === 0
                      ? 'Exam today'
                      : `${boot.nearestExam.daysRemaining}d left`}
                  </span>
                )}
                <LivePresencePill variant="compact" />
                {boot && !boot.ai.enabled && (
                  <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
                    Study notes mode
                  </span>
                )}
              </div>
              <p className="hidden text-xs text-[var(--text-2)] sm:block">
                {activeSubject
                  ? `${activeSubject.code} · ${activeSubject.name}`
                  : 'Personalised step-by-step exam prep'}
                {boot?.subjectProgress
                  ? ` · ${boot.subjectProgress.completionPercent}% syllabus done`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {boot && boot.subjects.length > 0 && !free && (
              <select
                aria-label="Choose subject"
                value={session?.subject_id || selectedSubjectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedSubjectId(nextId);
                  if (session) {
                    void startSession({ subjectId: nextId });
                  } else {
                    void loadBootstrap(nextId);
                  }
                }}
                className="w-full min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-medium text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] sm:w-56 sm:flex-none"
              >
                {boot.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setSession(null);
                setTurns([]);
                setSelectedChapters([]);
                setStoryStep('pick_subject');
                setLockieState('greeting');
              }}
              className="motion-press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)] hover:opacity-90"
              title="Start a brand new Lockie chat (previous chat stays saved in History)"
            >
              <Plus className="h-4 w-4" />
              <span>New chat</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerTab('history');
                setDrawerOpen(true);
                void loadSessionHistory();
              }}
              className="motion-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
              aria-label="History"
              title="Resume or delete past Lockie sessions"
            >
              <History className="h-4 w-4 text-[var(--accent-text)]" />
              <span className="hidden sm:inline">History</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(true);
                void loadDrawerExtras('roadmap');
                void loadDrawerExtras('mindmap');
              }}
              aria-label="Your progress"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
            >
              <LayoutList className="h-4 w-4 text-[var(--accent-text)]" />
              <span className="hidden sm:inline">Your progress</span>
              {(boot?.dueMistakesCount ?? 0) > 0 && (
                <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--on-accent)]">
                  {boot?.dueMistakesCount}
                </span>
              )}
            </button>

            {session && (
              <button
                type="button"
                onClick={() => void runAction('done_for_today')}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                title="Save spot & get today's wrap-up"
              >
                <PauseCircle className="h-4 w-4" />
                <span className="hidden xl:inline">Done for today</span>
              </button>
            )}
          </div>
        </header>

        {errorBanner && (
          <div
            role="alert"
            className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2.5 text-sm text-[var(--text)] md:px-6"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner('')}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Continuous Chat Surface */}
        <section className="flex min-h-0 flex-1 flex-col bg-[var(--surface)]">
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-6">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <Lockie state="working" size="md" />
                <p className="mt-3 text-sm font-medium text-[var(--text-2)]">
                  Waking Lockie up, one sec ☕
                </p>
                <Shimmer kind="cards" label="Loading your subjects…" className="mt-6 max-w-6xl" />
              </div>
            ) : isStoryView ? (
              /* Calm Story-Game Guide Home */
              <div className="mx-auto flex min-h-full max-w-6xl flex-col items-center justify-center py-2 text-center">
                <div className="mx-auto flex justify-center">
                  <Lockie state={lockieState} size="lg" />
                </div>

                {/* Lockie Narrator Bubble */}
                <div className="mt-4 w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-5 text-left shadow-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                    {boot?.persona?.lockie_name || 'Lockie'}
                    {boot?.student?.semesterName ? ` · ${boot.student.semesterName}` : ''}
                  </p>
                  <p className="mt-2 font-display text-xl sm:text-2xl font-bold text-[var(--text)] leading-snug">
                    <TypewriterText
                      key={`${freeUsed ? 'used' : storyStep ?? 'home'}-${storySubject?.id ?? 'none'}`}
                      text={
                        freeUsed && free
                          ? free.sessionId
                            ? `Your free session is on ${free.chapterName}. Shall we continue? 👀`
                            : 'You have used your free session. LOCKD+ opens every chapter 🔓'
                          : storyStep === 'pick_chapter'
                            ? `Which chapter of ${storySubject?.name}? You get one, so pick the scary one 😈`
                            : storyStep === 'confirm_chapter' && freeChapter
                              ? `${freeChapter.name}? This is your one free chapter. You cannot change it later 🔒`
                              :
                        storyStep === 'resume_check'
                          ? `Welcome back, ${boot?.student?.firstName || 'there'}. Continue ${
                              boot?.resumeChapterName || activeSubject?.name || 'where we saved'
                            }?`
                          : storyStep === 'pick_exam' && storySubject
                            ? `${storySubject.name}, solid pick 😤 Mid-Sem or End-Sem? I only teach what is in that syllabus.`
                            : free
                              ? `Heyyy ${boot?.student?.firstName || 'there'} 👋 you get one free session, on one chapter. Which subject?`
                              : `Heyyy ${boot?.student?.firstName || 'there'} 👋 what do you want to study today?`
                      }
                    />
                  </p>
                </div>

                {/* Story Choices / Subject Cards / Chapter Cards */}
                {storyStep === 'pick_chapter' && !freeUsed ? (
                  <div className="mt-5 w-full space-y-3 text-left">
                    {freeChapters.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {freeChapters.map((chapter) => (
                          <button
                            key={chapter.id}
                            type="button"
                            onClick={() => {
                              setFreeChapterId(chapter.id);
                              setStoryStep('confirm_chapter');
                            }}
                            className="flex min-h-14 flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-left transition hover:border-[var(--accent)]"
                          >
                            <span className="text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">Chapter {chapter.unitNumber}</span>
                            <span className="mt-1 font-display text-base font-bold text-[var(--text)]">{chapter.name}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] p-4 text-center text-sm text-[var(--text-2)]">
                        No chapters here yet. Pick another subject.
                      </p>
                    )}
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setStoryStep('pick_subject')}
                        className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs text-[var(--text-2)] hover:text-[var(--text)]"
                      >
                        ← Choose another subject
                      </button>
                    </div>
                  </div>
                ) : storyStep === 'pick_subject' && !freeUsed ? (
                  <div className="mt-5 w-full space-y-3 text-left">
                    {orderedSubjects.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {orderedSubjects.map(({ subject: sub, exam: subExam }, idx) => (
                          <button
                            key={sub.id}
                            type="button"
                            disabled={busy}
                            onClick={() => pickSubject(sub.id)}
                            className={`flex min-h-14 flex-col justify-between rounded-2xl border p-4 text-left transition ${
                              idx === 0
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]/45 hover:bg-[var(--accent-soft)]'
                                : 'border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
                                {idx < 4 && (
                                  <kbd className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                    {idx + 1}
                                  </kbd>
                                )}
                                {sub.code}
                              </span>
                              {subExam && (
                                <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--text)]">
                                  {subExam.daysRemaining === 0
                                    ? 'Exam today'
                                    : `${subExam.exam_type === 'mid_sem' ? 'Mid-Sem' : 'End-Sem'} · ${subExam.daysRemaining ?? '—'}d`}
                                </span>
                              )}
                            </div>
                            <p className="mt-2 font-display text-base font-bold text-[var(--text)]">
                              {sub.name}
                            </p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] p-4 text-center text-sm text-[var(--text-2)]">
                        No published subjects in your active semester yet — check Profile Settings if you need another semester.
                      </div>
                    )}
                    {!free && <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        disabled={busy || !storySubject}
                        onClick={() =>
                          void startSession({
                            subjectId: storySubject?.id ?? null,
                            examId: boot?.nearestExam?.id ?? null,
                          })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                      >
                        You decide 🫡
                      </button>
                    </div>}
                  </div>
                ) : (
                  <div className="mt-5 flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-center">
                    {storyActions.map((choice) => (
                      <button
                        key={choice.key}
                        type="button"
                        disabled={busy}
                        onClick={choice.run}
                        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition disabled:opacity-50 ${
                          choice.primary
                            ? 'bg-[var(--accent)] text-[var(--on-accent)] shadow-sm hover:bg-[var(--accent-hover)]'
                            : 'border border-[var(--border)] bg-[var(--surface-2)] font-semibold text-[var(--text)] hover:border-[var(--accent)]'
                        }`}
                      >
                        <kbd className="rounded border border-black/15 bg-black/5 px-1.5 py-0.5 font-mono text-[11px]">
                          {choice.key}
                        </kbd>
                        <span className={choice.note ? 'flex flex-col text-left' : ''}>
                          {choice.label}
                          {choice.note && <span className="text-xs font-medium opacity-80">{choice.note}</span>}
                        </span>
                      </button>
                    ))}
                    {freeUsed && (
                      <Link
                        href="/premium"
                        className={`inline-flex min-h-11 items-center justify-center rounded-xl px-5 py-2.5 text-sm font-bold ${
                          free?.sessionId
                            ? 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--accent)]'
                            : 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]'
                        }`}
                      >
                        See LOCKD+
                      </Link>
                    )}
                    {storyStep !== 'resume_check' && storyStep !== 'confirm_chapter' && !freeUsed && (
                      <button
                        type="button"
                        onClick={() => setStoryStep('pick_subject')}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs text-[var(--text-2)] hover:text-[var(--text)]"
                      >
                        ← Choose another subject
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Active Session Timeline */
              <div className="mx-auto max-w-[1500px] space-y-5">
                {turns.map((turn) => {
                  const isLockie = turn.speaker === 'lockie';
                  const isLatest = turn.id === latestLockieTurnId;
                  return (
                    <div
                      key={turn.id}
                      ref={isLatest ? latestTurnRef : undefined}
                      className={`flex scroll-mt-3 flex-col ${isLockie ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`motion-enter rounded-2xl px-4 py-3 ${
                          isLockie
                            ? 'w-full rounded-tl-md border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text)] sm:max-w-[92%]'
                            : 'max-w-[85%] rounded-br-md bg-[var(--accent)] text-[var(--on-accent)]'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-4">
                          <span className="text-xs font-semibold opacity-80">
                            {isLockie ? boot?.persona?.lockie_name || 'Lockie' : 'You'}
                          </span>
                          {isLockie && defaultTTSProvider.isSupported() && (
                            <button
                              type="button"
                              onClick={() => toggleSpeakTurn(turn)}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-2)] hover:bg-[var(--surface)]"
                              aria-label={speakingTurnId === turn.id ? 'Stop read aloud' : 'Read aloud'}
                            >
                              {speakingTurnId === turn.id ? (
                                <>
                                  <VolumeX className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3.5 w-3.5" />
                                  Listen
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {isLockie ? (
                          <div className="text-[15px] leading-relaxed text-[var(--text)]">
                            <GuideMarkdown content={turn.content} />
                          </div>
                        ) : (
                          <p className="whitespace-pre-line text-[15px] font-medium leading-relaxed">{turn.content}</p>
                        )}

                        {/* Structured Cards inside Turn */}
                        {Array.isArray(turn.cards) && turn.cards.length > 0 && (
                          <div className="mt-3 space-y-3">
                            {turn.cards.map((card, idx) => {
                              if (card.type === 'scope_chapters') {
                                const chapters = Array.isArray(card.data?.chapters)
                                  ? (card.data.chapters as Array<{
                                      id: string;
                                      unitNumber: number;
                                      name: string;
                                      topicCount?: number;
                                      completionPercent?: number;
                                      readinessLabel?: string;
                                      status?: string;
                                      recommended?: boolean;
                                    }>)
                                  : [];
                                return (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <h3 className="text-sm font-bold text-[var(--text)]">{card.title}</h3>
                                      {card.subtitle && (
                                        <span className="text-[11px] font-medium text-[var(--accent-text)]">
                                          {card.subtitle}
                                        </span>
                                      )}
                                    </div>
                                    {chapters.length > 0 && (
                                      <div className="grid gap-2.5 sm:grid-cols-2">
                                        {chapters.map((ch) => (
                                          <div
                                            key={ch.id}
                                            className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition ${
                                              ch.recommended
                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35'
                                                : 'border-[var(--border)] bg-[var(--surface-2)]'
                                            }`}
                                          >
                                            <div className="space-y-1">
                                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <span className="text-[11px] font-bold uppercase text-[var(--accent-text)]">
                                                  Chapter {ch.unitNumber}
                                                </span>
                                                <div className="flex items-center gap-1">
                                                  {ch.recommended && (
                                                    <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--on-accent)]">
                                                      Recommended
                                                    </span>
                                                  )}
                                                  {ch.status && (
                                                    <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-2)]">
                                                      {ch.status}
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                              <p className="text-xs sm:text-sm font-bold text-[var(--text)] leading-snug">
                                                {ch.name}
                                              </p>
                                              <p className="text-[11px] text-[var(--text-2)] font-mono tabular-nums">
                                                {ch.topicCount ?? 0} topics · {ch.completionPercent ?? 0}% done ·{' '}
                                                {ch.readinessLabel ?? 'Ready'}
                                              </p>
                                            </div>
                                            <button
                                              type="button"
                                              disabled={!isLatest || busy}
                                              onClick={() => void runAction('start_chapter', { chapterId: ch.id })}
                                              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                            >
                                              <Play className="h-3.5 w-3.5" />
                                              Start Chapter {ch.unitNumber}
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              }

                              if (card.type === 'full_prep')
                                return (
                                  <FullPrepCard
                                    key={idx}
                                    title={card.title}
                                    body={card.body}
                                    data={card.data ?? {}}
                                    active={isLatest && !busy}
                                    onRun={(action, payload) => void runAction(action, payload)}
                                  />
                                );

                              if (card.type === 'question' && card.data) {
                                const q = card.data as unknown as QuestionPayload & {
                                  difficulty?: string;
                                  beyondNotes?: boolean;
                                  workedSolution?: string[];
                                  hintCount?: number;
                                  hintsUsed?: number;
                                  answerType?: string;
                                  answerSchema?: StructuredQuestionSpec['answerSchema'];
                                };
                                return (
                                  <AcademicPaperCard
                                    key={idx}
                                    title={card.title}
                                    subtitle={q.questionType === 'short_answer' ? `${q.topicTitle} · ${q.marks ?? 5} marks` : q.topicTitle}
                                    difficulty={q.difficulty || 'hard'}
                                    beyondNotes={Boolean(q.beyondNotes)}
                                    sourceLabel={q.sourceLabel || card.subtitle}
                                    content={q.prompt}
                                  >
                                    <QuestionInputEngine
                                      key={q.questionId}
                                      question={{
                                        questionId: q.questionId,
                                        questionType: q.questionType,
                                        answerType: q.answerType || q.questionType,
                                        options: q.options,
                                        answerSchema: q.answerSchema,
                                      }}
                                      disabled={!isLatest || busy || q.questionId !== openQuestionId}
                                      onSubmit={(ans) => void submitAnswer(q, ans)}
                                    />
                                  </AcademicPaperCard>
                                );
                              }

                              const data = card.data ?? {};
                              const active = isLatest && !busy;
                              const run = (action: string, payload?: Record<string, unknown>) => void runAction(action, payload);
                              if (card.type === 'feedback' && data.marking)
                                return <MarkingCard key={idx} title={card.title} badge={card.badge} data={data} active={active} onRun={run} />;
                              if (card.type === 'feedback')
                                return <FeedbackCard key={idx} title={card.title} badge={card.badge} body={card.body} data={data} />;
                              if (card.type === 'progress')
                                return <ResultCard key={idx} title={card.title} badge={card.badge} body={card.body} data={data} />;
                              if (card.type === 'concept')
                                return (
                                  <BiteCard key={idx} title={card.title} subtitle={card.subtitle} body={card.body ?? ''} badge={card.badge} data={data} />
                                );
                              if (card.type === 'quick_check')
                                return (
                                  <QuickCheckCard key={idx} title={card.title} question={card.body ?? ''} data={data} active={active} onRun={run} />
                                );
                              if (card.type === 'topic_rating')
                                return <TopicRatingCard key={idx} title={card.title} body={card.body} data={data} active={active} onRun={run} />;
                              if (card.type === 'rescue')
                                return <RescueCard key={idx} title={card.title} body={card.body} data={data} active={active} onRun={run} />;
                              if (card.type === 'videos') return <VideosCard key={idx} title={card.title} body={card.body} data={data} />;
                              if (card.type === 'flashcards') return <FlashcardsCard key={idx} title={card.title} data={data} />;
                              if (card.type === 'trick') return <TrickCard key={idx} title={card.title} body={card.body} data={data} />;

                              if (card.type === 'upgrade') {
                                const ctaHref =
                                  typeof card.data?.ctaHref === 'string' ? card.data.ctaHref : '/premium';
                                return (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3.5"
                                  >
                                    <p className="text-sm font-bold text-[var(--text)]">{card.title}</p>
                                    {card.body && <GuideMarkdown content={card.body} className="mt-1 text-xs text-[var(--text-2)]" />}
                                    <Link
                                      href={ctaHref}
                                      className="mt-2.5 inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-bold text-[var(--on-accent)]"
                                    >
                                      {String(card.data?.ctaLabel || 'See the plans')}
                                    </Link>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={idx}
                                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-sm font-bold text-[var(--text)]">{card.title}</h3>
                                    {card.badge && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--amber-soft-text)]">
                                        {card.badge}
                                      </span>
                                    )}
                                  </div>
                                  {card.subtitle && (
                                    <p className="mt-0.5 text-[11px] text-[var(--text-2)]">{card.subtitle}</p>
                                  )}
                                  {card.body && (
                                    <div className="mt-2 text-sm text-[var(--text)]">
                                      <GuideMarkdown content={card.body} />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Compact Sources (N) Disclosure opening exact slide in DocumentViewer */}
                        {Array.isArray(turn.citations) && turn.citations.length > 0 && (
                          <SourcesExpander
                            className="mt-3"
                            sources={turn.citations.map((cit, cIdx) => ({
                              id: `${cit.resourceId}-${cIdx}`,
                              resourceId: cit.resourceId,
                              pageNumber: Number(cit.pageNumber) || 1,
                              label: cit.label,
                            }))}
                            onOpenSource={(src) => {
                              if (src.resourceId) {
                                setViewerDoc({
                                  resourceId: src.resourceId,
                                  pageNumber: Number(src.pageNumber) || 1,
                                });
                              }
                            }}
                          />
                        )}

                        {/* Tap-Chips below the latest Lockie turn */}
                        {isLockie && isLatest && Array.isArray(turn.chips) && turn.chips.length > 0 && (
                          <TurnChips key={turn.id} chips={turn.chips} busy={busy} onRun={(action, payload) => void runAction(action, payload)} />
                        )}
                      </div>
                    </div>
                  );
                })}

                {busy && mine && (
                  <div className="flex flex-col items-end">
                    <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-[var(--accent)] px-4 py-3 text-[15px] font-medium leading-relaxed text-[var(--on-accent)]">{mine}</p>
                  </div>
                )}
                {busy && draft && (
                  <div className="w-full rounded-2xl rounded-tl-md border border-[var(--border)] bg-[var(--surface-3)] px-4 py-3 text-[15px] leading-relaxed text-[var(--text)] sm:max-w-[92%]" aria-hidden="true" data-testid="lockie-draft">
                    <GuideMarkdown content={draft} />
                  </div>
                )}
                {busy && <WaitingLine />}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Persistent Bottom Composer */}
          <form
            onSubmit={sendFreeMessage}
            className="flex shrink-0 items-center gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-3 md:px-6"
          >
            <input
              type="text"
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              disabled={busy || loading || Boolean(free && isStoryView)}
              placeholder={
                free && isStoryView
                  ? freeUsed ? 'Open your chapter to chat' : 'Pick your chapter first 👆'
                  : session
                  ? 'Ask me anything, no question is too silly 🫶'
                  : 'Or just type a topic or subject…'
              }
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-2)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={busy || loading || !composer.trim()}
              aria-label="Send message to Lockie"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)] transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>

      {/* "Your progress" Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Your study progress drawer"
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-[var(--surface)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text)]">Your progress</h2>
                <p className="text-xs text-[var(--text-2)]">
                  Your plan, mind map, mistakes and past chats.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close progress drawer"
                className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--text-2)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] bg-[var(--surface-2)] px-5 py-2.5">
              {(
                [
                  { id: 'overview', label: 'Overview', icon: Compass },
                  { id: 'roadmap', label: 'Roadmap', icon: MapIcon },
                  { id: 'mindmap', label: 'Mindmap', icon: BookOpen },
                  { id: 'exam_prep', label: 'Sample Paper & Points', icon: FileText },
                  { id: 'mistakes', label: 'Mistakes', icon: CheckCircle2 },
                  { id: 'insights', label: 'Nudges & Batch', icon: MessageSquare },
                  { id: 'history', label: 'History', icon: History },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setDrawerTab(id);
                    if (id === 'roadmap' || id === 'mindmap') {
                      void loadDrawerExtras(id);
                    } else if (id === 'history') {
                      void loadSessionHistory();
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    drawerTab === id
                      ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                      : 'text-[var(--text-2)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {drawerTab === 'overview' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                      Your progress in {activeSubject?.code || 'this subject'}
                    </p>
                    <p className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
                      {boot?.subjectProgress?.completionPercent ?? 0}% complete
                    </p>
                    <p className="text-xs text-[var(--text-2)]">
                      {boot?.subjectProgress?.readinessPercent !== null &&
                      boot?.subjectProgress?.readinessPercent !== undefined
                        ? `Exam readiness from your quizzes: ${boot.subjectProgress.readinessPercent}%`
                        : 'Finish a quiz with Lockie and I will show how exam-ready you are.'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                    <h3 className="text-sm font-bold text-[var(--text)]">Optional practice & extras</h3>
                    <p className="mt-0.5 text-xs text-[var(--text-2)]">
                      Bored of me already? Rude 😤 but fine, try these:
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href="/subjects"
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        Subjects & Notes Vault
                      </Link>
                      <Link
                        href="/quiz"
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        Solo Quiz Arena
                      </Link>
                      <Link
                        href="/arena"
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        Battle Arena
                      </Link>
                      <Link
                        href="/rescue-kit"
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        Rescue Kit
                      </Link>
                      {activeSubject?.id && (
                        <a
                          href={`/api/guide/share-card?subjectId=${encodeURIComponent(activeSubject.id)}`}
                          className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
                        >
                          Download milestone card
                        </a>
                      )}
                    </div>
                  </div>

                  {session && (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                      <h3 className="text-sm font-bold text-[var(--text)]">Privacy & Session Data</h3>
                      <p className="mt-1 text-xs text-[var(--text-2)]">
                        Session chats auto-expire after 90 days. You can permanently delete this session anytime.
                      </p>
                      {confirmDeleteId === 'current' ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-[var(--text)]">{free?.sessionId === session.id ? 'This is your one free session. If you delete it, you do not get another.' : 'Delete this chat for good? Your XP and progress stay.'}</span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession()}
                            className="min-h-10 rounded-xl bg-[var(--danger-text)] px-3 text-xs font-semibold text-[var(--surface)]"
                          >
                            Delete it
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                          >
                            Keep it
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('current')}
                          className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--danger-border)] px-3 text-xs font-semibold text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete this chat
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'roadmap' && (
                <div className="space-y-4">
                  {whyThisPlan && (
                    <div className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text)]">
                      <span className="font-bold text-[var(--accent-text)]">Why this plan? </span>
                      {whyThisPlan}
                    </div>
                  )}

                  {descriptiveDays.length > 0 ? (
                    descriptiveDays.map((day) => (
                      <div
                        key={day.date}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-sm font-bold text-[var(--text)]">
                            {day.dayLabel} · {day.date}
                          </span>
                          <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                            {day.daysRemaining !== null ? `${day.daysRemaining}d before exam` : `${day.totalMinutes} min`}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-2)]">{day.dayGoal}</p>
                        <div className="space-y-2">
                          {day.blocks.map((blk) => (
                            <div
                              key={blk.id}
                              className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
                            >
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--accent-text)]">
                                  {blk.blockType} · {blk.estimatedMinutes}m
                                </span>
                                <p className="text-xs font-semibold text-[var(--text)]">{blk.title}</p>
                                <p className="text-[11px] text-[var(--text-2)]">{blk.goal}</p>
                                <p className="text-[11px] text-[var(--text-2)] opacity-85">
                                  Outcome: {blk.measurableOutcome}
                                </p>
                              </div>
                              {blk.topic_id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDrawerOpen(false);
                                    void runAction('next_topic', { topicId: blk.topic_id });
                                  }}
                                  className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-bold text-[var(--on-accent)]"
                                >
                                  Study
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : planItems.length === 0 ? (
                    <p className="text-sm text-[var(--text-2)]">
                      Start a Lockie session to generate your day-by-day study roadmap.
                    </p>
                  ) : (
                    planItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[var(--accent-text)]">
                            {item.scheduled_date} · {item.mission_type} · {item.estimated_minutes} min
                          </p>
                          <p className="text-sm font-semibold text-[var(--text)]">{item.title}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerOpen(false);
                            void runAction('next_topic', { topicId: item.topic_id });
                          }}
                          className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--on-accent)]"
                        >
                          Study
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'mindmap' && (
                <div>
                  {mindmapFlowNodes.length === 0 ? (
                    <p className="text-sm text-[var(--text-2)]">
                      Start a session to inspect the subject mindmap.
                    </p>
                  ) : (
                    <MindmapView
                      subjectName={activeSubject?.name || 'Subject'}
                      subjectSlug={activeSubject?.slug}
                      nodes={mindmapFlowNodes}
                      edges={mindmapEdges}
                      chapters={mindmapData?.chapters ?? []}
                      isLiveFallback={Boolean(mindmapData?.isLiveFallback)}
                      exportAllowed={true}
                      onStartMissionTopic={(topic) => {
                        setDrawerOpen(false);
                        void runAction('next_topic', { topicId: topic.id });
                      }}
                    />
                  )}
                </div>
              )}

              {drawerTab === 'exam_prep' && (
                <div className="space-y-6">
                  <SamplePaperView
                    subjectId={activeSubject?.id || ''}
                    subjectName={activeSubject?.name || 'Subject'}
                    examType={session && session.subject_id === activeSubject?.id ? session.exam_type : undefined}
                    onFixWeakTopic={(topicId) => {
                      setDrawerOpen(false);
                      void runAction('next_topic', { topicId });
                    }}
                  />
                  {activeSubject?.id && <LastPointsView subjectId={activeSubject.id} />}
                </div>
              )}

              {drawerTab === 'mistakes' && <MistakeNotebookPanel />}
              {drawerTab === 'insights' && <NudgeAndInsightsPanel />}
              {drawerTab === 'history' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text)]">Saved Lockie Sessions</h3>
                      <p className="text-xs text-[var(--text-2)]">
                        Auto-purged after 90 days. Pick up exact chat &amp; question state anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        setSession(null);
                        setTurns([]);
                        setSelectedChapters([]);
                        setStoryStep('pick_subject');
                        setLockieState('greeting');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--amber)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> New chat
                    </button>
                  </div>

                  {historyLoading ? (
                    <Shimmer label="Loading saved sessions…" />
                  ) : sessionHistory.length === 0 ? (
                    <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-xs text-[var(--text-2)]">
                      No saved Lockie sessions yet. Start any topic to save your progress automatically.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {sessionHistory.map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                            session?.id === item.id
                              ? 'border-[var(--amber)] bg-[var(--amber-soft)]/20'
                              : 'border-[var(--border)] bg-[var(--surface-2)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-[var(--accent-text)]">
                              {item.subject_code} · {item.status === 'completed' ? 'finished' : item.status === 'paused_for_day' ? 'paused' : 'saved'}
                            </div>
                            <div className="truncate text-sm font-semibold text-[var(--text)]">
                              {item.chapter_title || item.subject_name}
                            </div>
                            <div className="text-[11px] text-[var(--text-2)]">
                              {free?.sessionId === item.id && 'Your one free session. '}Updated {new Date(item.last_activity_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void resumeSavedSession(item.id, item.status)}
                              className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--on-accent)]"
                            >
                              Resume
                            </button>
                            {confirmDeleteId === item.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    void deleteHistoryItem(item.id);
                                  }}
                                  className="rounded-lg bg-[var(--danger-text)] px-2.5 py-1.5 text-xs font-semibold text-[var(--surface)]"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[var(--text)]"
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label={`Delete session ${item.chapter_title || item.subject_name}`}
                                className="rounded-lg p-2 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Source citation viewer modal */}
      {viewerDoc && (
        <DocumentViewer
          resourceId={viewerDoc.resourceId}
          initialPage={viewerDoc.pageNumber}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </PageShell>
  );
}
