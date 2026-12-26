'use client';

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  CheckCircle2,
  GitBranch,
  History,
  Pin,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  ThumbsDown,
} from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { AdminGuideAvatarPanel } from './AdminGuideAvatarPanel';
import { AdminGuideContentQueue } from './AdminGuideContentQueue';
import { AdminGuideKnowledgePanel } from './AdminGuideKnowledgePanel';
import { AdminGuideSessionsPanel } from './AdminGuideSessionsPanel';
import { AdminMemoryVideoPanel } from './AdminMemoryVideoPanel';
import { useAdminSemester } from './AdminSemesterContext';
import { sanitizeLockieText } from '@/lib/guide/persona.mjs';

const ADMIN_TABS = ['settings', 'sessions', 'persona', 'gates', 'graph', 'content', 'knowledge', 'memory_video', 'analytics', 'feedback'] as const;
type AdminTab = (typeof ADMIN_TABS)[number];
const noSubscription = () => () => {};

export function AdminGuideConsole({ initialTab }: { initialTab?: AdminTab } = {}) {
  const { matchesSubject } = useAdminSemester();
  const [picked, setTab] = useState<AdminTab | null>(null);
  // Read after hydration, so the server and the browser first draw the same tab.
  const linked = useSyncExternalStore(
    noSubscription,
    () => new URLSearchParams(window.location.search).get('tab'),
    () => null,
  );
  const tab = picked ?? ADMIN_TABS.find((t) => t === linked) ?? initialTab ?? 'settings';
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Settings & Contextual Chips
  const [settings, setSettings] = useState({
    enabled: false,
    rollout_at: new Date().toISOString().slice(0, 16),
    motion_default: 'full',
    web_search_enabled: false,
  });
  const [chips, setChips] = useState<Array<{ id: string; route_prefix: string; label: string; prompt_template: string; enabled: boolean }>>([]);
  const [newChip, setNewChip] = useState({ route_prefix: '/', label: '', prompt_template: '' });

  // Persona
  const [personaVersions, setPersonaVersions] = useState<Array<Record<string, unknown>>>([]);
  const [personaDraft, setPersonaDraft] = useState({
    lockie_name: 'Lockie',
    tone_dial: 'chill',
    emoji_level: 'light',
    hinglish_enabled: false,
    greeting_template: 'Hey {name}! Ready to take one focused step toward {exam}?',
    banned_phrases_csv: 'pull an all-nighter, sleep is optional',
    style_instructions: 'Keep replies crisp (2-4 sentences before a structured card).',
  });

  // Feature Gates
  const [gates, setGates] = useState<Array<Record<string, unknown>>>([]);

  // Topic Graph
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [subjectId, setSubjectId] = useState('');
  const [graphData, setGraphData] = useState<{
    topics: Array<Record<string, unknown>>;
    prerequisites: Array<Record<string, unknown>>;
    resources: Array<Record<string, unknown>>;
    questions: Array<Record<string, unknown>>;
  }>({ topics: [], prerequisites: [], resources: [], questions: [] });
  const [newTopicName, setNewTopicName] = useState('');
  const [newTopicImportance, setNewTopicImportance] = useState(3);

  // Analytics & Feedback
  const [analytics, setAnalytics] = useState<Record<string, unknown> | null>(null);
  const [feedbackItems, setFeedbackItems] = useState<Array<Record<string, unknown>>>([]);

  const flash = (msg: string) => {
    setErrMsg('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 4000);
  };

  const loadSettings = useCallback(async () => {
    const res = await fetch('/api/admin/guide/settings', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data?.settings) {
      setSettings({
        enabled: Boolean(data.settings.enabled),
        rollout_at: String(data.settings.rollout_at || '').slice(0, 16),
        motion_default: data.settings.motion_default || 'full',
        web_search_enabled: Boolean(data.settings.web_search_enabled),
      });
    }
    if (Array.isArray(data?.chips)) {
      setChips(data.chips);
    }
  }, []);

  const loadPersona = useCallback(async () => {
    const res = await fetch('/api/admin/guide/persona', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data?.versions) setPersonaVersions(data.versions);
    if (data?.active) {
      setPersonaDraft({
        lockie_name: String(data.active.lockie_name || 'Lockie'),
        tone_dial: String(data.active.tone_dial || 'chill'),
        emoji_level: String(data.active.emoji_level || 'light'),
        hinglish_enabled: Boolean(data.active.hinglish_enabled),
        greeting_template: String(data.active.greeting_template || ''),
        banned_phrases_csv: Array.isArray(data.active.banned_phrases) ? data.active.banned_phrases.join(', ') : '',
        style_instructions: String(data.active.style_instructions || ''),
      });
    }
  }, []);

  const loadGates = useCallback(async () => {
    const res = await fetch('/api/admin/guide/feature-gates', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data?.gates) setGates(data.gates);
  }, []);

  const loadGraph = useCallback(async (targetSub?: string) => {
    const qs = targetSub ? `?subjectId=${encodeURIComponent(targetSub)}` : '';
    const res = await fetch(`/api/admin/guide/topic-graph${qs}`, { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data) {
      setSubjects(data.subjects ?? []);
      if (!targetSub && data.subjectId) setSubjectId(data.subjectId);
      setGraphData({
        topics: data.topics ?? [],
        prerequisites: data.prerequisites ?? [],
        resources: data.resources ?? [],
        questions: data.questions ?? [],
      });
    }
  }, []);

  // The topic graph follows the semester picked at the top.
  const firstSubject = subjects.find((item) => matchesSubject(item.id))?.id;
  const strayed = Boolean(subjects.length && firstSubject && !(subjects.some((item) => item.id === subjectId) && matchesSubject(subjectId)));
  useEffect(() => {
    if (!strayed || !firstSubject) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setSubjectId(firstSubject);
      void loadGraph(firstSubject);
    });
    return () => { active = false; };
  }, [firstSubject, loadGraph, strayed]);

  const loadAnalytics = useCallback(async () => {
    const res = await fetch('/api/admin/guide/analytics', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data) setAnalytics(data);
  }, []);

  const loadFeedback = useCallback(async () => {
    const res = await fetch('/api/admin/guide/feedback', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (data?.items) setFeedbackItems(data.items);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      void loadSettings();
      void loadPersona();
      void loadGates();
      void loadGraph();
      void loadAnalytics();
      void loadFeedback();
    });
    return () => {
      active = false;
    };
  }, [loadSettings, loadPersona, loadGates, loadGraph, loadAnalytics, loadFeedback]);

  const saveSettings = async () => {
    const res = await fetch('/api/admin/guide/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: settings.enabled,
        rollout_at: settings.rollout_at ? new Date(settings.rollout_at).toISOString() : new Date().toISOString(),
        motion_default: settings.motion_default,
        web_search_enabled: settings.web_search_enabled,
      }),
    });
    if (res.ok) flash('Guide settings saved cleanly.');
    else setErrMsg('Failed to save Guide settings.');
  };

  const publishPersona = async (rollbackFromId?: string) => {
    const bodyPayload = rollbackFromId
      ? { rollbackFromId }
      : {
          ...personaDraft,
          banned_phrases: personaDraft.banned_phrases_csv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        };
    const res = await fetch('/api/admin/guide/persona', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
    if (res.ok) {
      flash(rollbackFromId ? 'Rolled back cleanly as a new active version.' : 'Published new Lockie persona version.');
      void loadPersona();
    } else setErrMsg('Could not publish persona version.');
  };

  const saveGate = async (gate: Record<string, unknown>) => {
    const res = await fetch('/api/admin/guide/feature-gates', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(gate),
    });
    if (res.ok) {
      flash(`Updated gate: ${String(gate.feature_key)}`);
      void loadGates();
    } else setErrMsg('Could not update feature gate.');
  };

  const runGraphAction = async (payload: Record<string, unknown>, label: string) => {
    const res = await fetch('/api/admin/guide/topic-graph', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      flash(label);
      void loadGraph(subjectId);
    } else setErrMsg(`Action failed: ${label}`);
  };

  const simulatedGreeting = sanitizeLockieText(
    personaDraft.greeting_template
      .replace('{name}', 'Ananya')
      .replace('{exam}', 'Business Statistics Mid-Sem'),
    personaDraft.banned_phrases_csv.split(','),
  );

  return (
    <div className="space-y-6 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--text)]">Guide Mode &amp; Lockie Control Center</h1>
          <p className="text-xs text-[var(--text-2)]">
            Manage global rollout, Lockie persona versions, feature entitlements, topic graphs, and answer quality.
          </p>
        </div>
      </div>

      {statusMsg && (
        <div role="status" className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text)]">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger-text)]">
          {errMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div role="tablist" className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
        {[
          { key: 'settings', label: 'Rollout & Switch', Icon: Sliders },
          { key: 'sessions', label: 'Sessions & Readiness', Icon: CheckCircle2 },
          { key: 'persona', label: 'Persona & Preview', Icon: Sparkles },
          { key: 'gates', label: 'Feature Gates', Icon: Shield },
          { key: 'graph', label: 'Topic Graph', Icon: GitBranch },
          { key: 'content', label: 'Premium Content', Icon: Sparkles },
          { key: 'knowledge', label: 'Lockie Knowledge', Icon: History },
          { key: 'memory_video', label: 'Memory Lab & Videos', Icon: Sparkles },
          { key: 'analytics', label: 'Analytics', Icon: History },
          { key: 'feedback', label: 'Quality Queue', Icon: ThumbsDown },
        ].map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key as AdminTab)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
              tab === key ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'sessions' && (
        <AdminGuideSessionsPanel
          onNotice={flash}
          onError={(msg) => setErrMsg(msg)}
        />
      )}

      {tab === 'settings' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 max-w-2xl">
          <h2 className="text-base font-bold text-[var(--text)]">Global Guide Mode Switch &amp; Rollout Date</h2>
          <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Enable Guide Mode globally (kept OFF by default until verified on staging)</span>
          </label>
          <label className="flex items-center gap-2.5 text-sm font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={settings.web_search_enabled}
              onChange={(e) => setSettings((s) => ({ ...s, web_search_enabled: e.target.checked }))}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Enable OpenAI Web Search in Ask Lockie (OFF by default; marks web results &ldquo;From the web&rdquo;)</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--text-2)]">Rollout Date (new students after this default to Guide)</span>
              <input
                type="datetime-local"
                value={settings.rollout_at}
                onChange={(e) => setSettings((s) => ({ ...s, rollout_at: e.target.value }))}
                className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--text-2)]">Default Lockie motion intensity</span>
              <select
                value={settings.motion_default}
                onChange={(e) => setSettings((s) => ({ ...s, motion_default: e.target.value }))}
                className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
              >
                <option value="full">Full</option>
                <option value="reduced">Reduced</option>
                <option value="off">Off</option>
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={() => void saveSettings()}
            className="inline-flex min-h-10 items-center rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            Save Rollout Settings
          </button>

          <div className="border-t border-[var(--border)] pt-4 space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)]">Lockie Quick Suggestion Chips</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Route (/ or /subjects)"
                value={newChip.route_prefix}
                onChange={(e) => setNewChip((c) => ({ ...c, route_prefix: e.target.value }))}
                className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
              />
              <input
                type="text"
                placeholder="Chip button label"
                value={newChip.label}
                onChange={(e) => setNewChip((c) => ({ ...c, label: e.target.value }))}
                className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Prompt sent on tap"
                  value={newChip.prompt_template}
                  onChange={(e) => setNewChip((c) => ({ ...c, prompt_template: e.target.value }))}
                  className="min-h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch('/api/admin/guide/settings', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ chipAction: 'create', ...newChip }),
                    });
                    if (res.ok) {
                      setNewChip({ route_prefix: '/', label: '', prompt_template: '' });
                      flash('Added suggestion chip.');
                      void loadSettings();
                    }
                  }}
                  className="rounded-lg bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-text)]"
                >
                  Add
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {chips.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-[var(--accent-text)] mr-2">{c.route_prefix}</span>
                    <span className="font-semibold text-[var(--text)]">{c.label}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/admin/guide/settings', {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ chipAction: 'toggle', chipId: c.id, enabled: !c.enabled }),
                        });
                        void loadSettings();
                      }}
                      className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px]"
                    >
                      {c.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/admin/guide/settings', {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ chipAction: 'delete', chipId: c.id }),
                        });
                        void loadSettings();
                      }}
                      className="rounded border border-[var(--danger)] px-2 py-0.5 text-[11px] text-[var(--danger-text)]"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === 'persona' && (
        <div className="space-y-5">
          <AdminGuideAvatarPanel
            onNotice={flash}
            onError={(m) => {
              setStatusMsg('');
              setErrMsg(m);
            }}
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--text)]">Lockie Persona Editor</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="text-[var(--text-2)]">Name</span>
                <input
                  type="text"
                  value={personaDraft.lockie_name}
                  onChange={(e) => setPersonaDraft((p) => ({ ...p, lockie_name: e.target.value }))}
                  className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[var(--text-2)]">Tone dial</span>
                <select
                  value={personaDraft.tone_dial}
                  onChange={(e) => setPersonaDraft((p) => ({ ...p, tone_dial: e.target.value }))}
                  className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)]"
                >
                  <option value="chill">Chill</option>
                  <option value="hype">Hype</option>
                  <option value="strict">Strict</option>
                </select>
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[var(--text-2)]">Emoji level</span>
                <select
                  value={personaDraft.emoji_level}
                  onChange={(e) => setPersonaDraft((p) => ({ ...p, emoji_level: e.target.value }))}
                  className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)]"
                >
                  <option value="none">None</option>
                  <option value="light">Light</option>
                  <option value="expressive">Expressive</option>
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text)]">
              <input
                type="checkbox"
                checked={personaDraft.hinglish_enabled}
                onChange={(e) => setPersonaDraft((p) => ({ ...p, hinglish_enabled: e.target.checked }))}
              />
              <span>Enable gentle Hinglish expressions (disabled by default)</span>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Greeting template</span>
              <input
                type="text"
                value={personaDraft.greeting_template}
                onChange={(e) => setPersonaDraft((p) => ({ ...p, greeting_template: e.target.value }))}
                className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Banned phrases (comma separated)</span>
              <input
                type="text"
                value={personaDraft.banned_phrases_csv}
                onChange={(e) => setPersonaDraft((p) => ({ ...p, banned_phrases_csv: e.target.value }))}
                className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-[var(--text)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Safe style instructions</span>
              <textarea
                rows={3}
                value={personaDraft.style_instructions}
                onChange={(e) => setPersonaDraft((p) => ({ ...p, style_instructions: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-[var(--text)]"
              />
            </label>

            <button
              type="button"
              onClick={() => void publishPersona()}
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)]"
            >
              Publish New Persona Version
            </button>
          </section>

          <div className="space-y-4">
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <h2 className="text-base font-bold text-[var(--text)]">Simulated Student Preview</h2>
              <div className="flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                <Lockie state="greeting" size={120} message={simulatedGreeting} />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-[var(--text)]">{personaDraft.lockie_name} ({personaDraft.tone_dial})</div>
                  <p className="text-[var(--text-2)]">{simulatedGreeting}</p>
                  <p className="text-[var(--text-3)]">Core guardrails active: source-grounded citations, max 1 question at a time, no all-nighters.</p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5">
              <h2 className="text-base font-bold text-[var(--text)]">Version History (Immutable)</h2>
              <ul className="space-y-2 max-h-60 overflow-y-auto text-xs">
                {personaVersions.map((v) => (
                  <li key={String(v.id)} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                    <div>
                      <span className="font-mono font-semibold text-[var(--text)]">v{String(v.version_number)}</span>{' '}
                      <span className="text-[var(--text-2)]">· {String(v.tone_dial)} · {String(v.lockie_name)}</span>
                      {Boolean(v.is_active) && (
                        <span className="ml-2 rounded-full bg-[var(--blue-soft)] px-2 py-0.5 font-semibold text-[var(--blue)]">Active</span>
                      )}
                    </div>
                    {!v.is_active && (
                      <button
                        type="button"
                        onClick={() => void publishPersona(String(v.id))}
                        className="rounded-lg border border-[var(--border)] px-2.5 py-1 font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        Restore as new
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>
          </div>
        </div>
      )}

      {tab === 'gates' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 overflow-x-auto">
          <h2 className="text-base font-bold text-[var(--text)]">Feature Gate Matrix</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-2)]">
                <th className="py-2 pr-3">Feature</th>
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 pr-3">Daily limit</th>
                <th className="py-2 pr-3">Free trial credits</th>
                <th className="py-2 pr-3">Monthly free</th>
                <th className="py-2 pr-3">Enabled</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {gates.map((g, idx) => (
                <tr key={String(g.feature_key)}>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-[var(--text)]">{String(g.title || g.feature_key)}</div>
                    <div className="font-mono text-[var(--text-3)]">{String(g.feature_key)}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={String(g.tier)}
                      onChange={(e) => {
                        const copy = [...gates];
                        copy[idx] = { ...g, tier: e.target.value };
                        setGates(copy);
                      }}
                      className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--text)]"
                    >
                      <option value="free">free</option>
                      <option value="premium">premium</option>
                      <option value="launch_pass">launch_pass</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={0}
                      placeholder="Unlimited"
                      value={g.daily_limit === null || g.daily_limit === undefined ? '' : Number(g.daily_limit)}
                      onChange={(e) => {
                        const copy = [...gates];
                        copy[idx] = { ...g, daily_limit: e.target.value === '' ? null : Number(e.target.value) };
                        setGates(copy);
                      }}
                      className="w-24 min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--text)]"
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={0}
                      value={Number(g.free_trial_credits ?? 0)}
                      onChange={(e) => {
                        const copy = [...gates];
                        copy[idx] = { ...g, free_trial_credits: Number(e.target.value) };
                        setGates(copy);
                      }}
                      className="w-20 min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--text)]"
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={0}
                      value={Number(g.monthly_free_limit ?? 0)}
                      onChange={(e) => {
                        const copy = [...gates];
                        copy[idx] = { ...g, monthly_free_limit: Number(e.target.value) };
                        setGates(copy);
                      }}
                      className="w-20 min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-[var(--text)]"
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="checkbox"
                      checked={Boolean(g.enabled)}
                      onChange={(e) => {
                        const copy = [...gates];
                        copy[idx] = { ...g, enabled: e.target.checked };
                        setGates(copy);
                      }}
                    />
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => void saveGate(g)}
                      className="min-h-9 rounded-lg bg-[var(--accent-soft)] px-3 font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] hover:text-white"
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'graph' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <select
              aria-label="Choose subject for topic graph"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                void loadGraph(e.target.value);
              }}
              className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)]"
            >
              {subjects
                .filter((s) => matchesSubject(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void runGraphAction({ action: 'generate-draft', subjectId }, 'Generated draft topic hierarchy & links (still hidden from students until approved).')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--text)]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sync &amp; Tag Drafts</span>
              </button>
              <button
                type="button"
                onClick={() => void runGraphAction({ action: 'approve-all-drafts', subjectId }, 'Approved all draft topics and associations for students.')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--on-accent)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve All Drafts</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <input
              type="text"
              placeholder="New draft topic title…"
              value={newTopicName}
              onChange={(e) => setNewTopicName(e.target.value)}
              className="min-h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            />
            <select
              value={newTopicImportance}
              onChange={(e) => setNewTopicImportance(Number(e.target.value))}
              className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>Importance {n}/5</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!newTopicName.trim()}
              onClick={() => {
                void runGraphAction(
                  { action: 'create-topic', subjectId, name: newTopicName.trim(), importance: newTopicImportance },
                  'Created new draft topic.',
                );
                setNewTopicName('');
              }}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent-text)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Topic (Draft)</span>
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-[var(--text)]">Topics ({graphData.topics.length})</h2>
            {graphData.topics.map((t) => {
              const isPublished = t.status === 'published' || t.status === 'approved';
              return (
                <div key={String(t.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text)]">{String(t.name)}</span>
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${isPublished ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'bg-[var(--accent-soft)] text-[var(--amber-soft-text)]'}`}>
                        {isPublished ? 'Approved' : 'Draft (Hidden)'}
                      </span>
                      {Boolean(t.admin_pin) && (
                        <span className="inline-flex items-center gap-1 text-[var(--amber-soft-text)] font-semibold">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          Pinned
                        </span>
                      )}
                    </div>
                    <div className="text-[var(--text-2)]">
                      Importance {String(t.importance)}/5 · Weightage {String(t.exam_weightage)}%
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void runGraphAction({ action: 'update-topic', topicId: t.id, admin_pin: !t.admin_pin }, t.admin_pin ? 'Removed focus pin' : 'Pinned for exam focus')}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-1 font-medium text-[var(--text)]"
                    >
                      {t.admin_pin ? 'Unpin' : 'Pin focus'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void runGraphAction({ action: 'set-topic-status', topicId: t.id, status: isPublished ? 'draft' : 'published' }, isPublished ? 'Moved back to draft' : 'Approved topic')}
                      className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)]"
                    >
                      {isPublished ? 'Unapprove' : 'Approve'}
                    </button>
                  </div>
                </div>
              );
            })}

            {graphData.resources.length > 0 && (
              <div className="pt-3 space-y-2">
                <h3 className="text-xs font-bold text-[var(--text-2)]">Proposed Material Associations ({graphData.resources.length})</h3>
                {graphData.resources.map((r) => (
                  <div key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text)]">
                        {String((r.resources as { title?: string } | null)?.title || r.resource_id)} · <span className="font-mono">{String(r.status)}</span>
                      </div>
                      {Boolean(r.evidence_excerpt) && (
                        <p className="text-[var(--text-3)] truncate max-w-xl">{String(r.evidence_excerpt)}</p>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void runGraphAction({ action: 'review-link', kind: 'resource', linkId: r.id, status: 'approved' }, 'Approved resource link')}
                        className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)]"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void runGraphAction({ action: 'review-link', kind: 'resource', linkId: r.id, status: 'rejected' }, 'Rejected resource link')}
                        className="rounded-lg border border-[var(--danger)] px-2.5 py-1 font-semibold text-[var(--danger-text)]"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'analytics' && analytics && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Roadmaps created', value: String(analytics.roadmapsCreated ?? 0) },
              { label: 'Mission completion rate', value: `${String(analytics.missionCompletionRate ?? 0)}%` },
              { label: 'Drop-off plans', value: String(analytics.dropOffCount ?? 0) },
              { label: 'Upgrade conversion', value: `${String(analytics.upgradeConversionRate ?? 0)}%` },
              { label: 'AI cost / active student', value: `₹${String(analytics.costPerStudentInr ?? 0)}` },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="text-xs text-[var(--text-2)]">{card.label}</div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text)]">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
            <h2 className="text-sm font-bold text-[var(--text)]">Struggling Topics (Aggregate Mastery &lt; 65%)</h2>
            {Array.isArray(analytics.strugglingTopics) && analytics.strugglingTopics.length > 0 ? (
              <ul className="space-y-1.5 text-xs">
                {(analytics.strugglingTopics as Array<{ topicId: string; name: string; avgMastery: number; attempts: number }>).map((t) => (
                  <li key={t.topicId} className="flex justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                    <span className="font-medium text-[var(--text)]">{t.name}</span>
                    <span className="font-mono text-[var(--danger-text)]">{t.avgMastery}% avg ({t.attempts} logs)</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-2)]">No struggling topics flagged yet.</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-1">
              <p className="font-bold text-[var(--text)]">Teach-Back Mode</p>
              <p className="text-[var(--text-2)]">
                Sessions: <span className="font-mono text-[var(--text)]">{String((analytics.teachBack as { sessions?: number } | undefined)?.sessions ?? 0)}</span> · Completion:{' '}
                <span className="font-mono text-[var(--text)]">{String((analytics.teachBack as { completionRate?: number } | undefined)?.completionRate ?? 0)}%</span>
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-1">
              <p className="font-bold text-[var(--text)]">Mistake Notebook</p>
              <p className="text-[var(--text-2)]">
                Items: <span className="font-mono text-[var(--text)]">{String((analytics.mistakeNotebook as { itemsCreated?: number } | undefined)?.itemsCreated ?? 0)}</span> · Reviews:{' '}
                <span className="font-mono text-[var(--text)]">{String((analytics.mistakeNotebook as { reviewsCompleted?: number } | undefined)?.reviewsCompleted ?? 0)}</span>
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-1">
              <p className="font-bold text-[var(--text)]">Batch Insights (k ≥ 10)</p>
              <p className="text-[var(--text-2)]">
                Cohort: <span className="font-mono text-[var(--text)]">{String((analytics.batchInsights as { cohortSize?: number } | undefined)?.cohortSize ?? 0)}</span> ·{' '}
                {(analytics.batchInsights as { thresholdMet?: boolean } | undefined)?.thresholdMet ? 'Active' : 'Suppressed (< 10)'} · Hidden groups:{' '}
                <span className="font-mono">{String((analytics.batchInsights as { suppressedCount?: number } | undefined)?.suppressedCount ?? 0)}</span>
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-1">
              <p className="font-bold text-[var(--text)]">Study Nudges</p>
              <p className="text-[var(--text-2)]">
                Opt-in: <span className="font-mono text-[var(--text)]">{String((analytics.nudgesSummary as { optInRate?: number } | undefined)?.optInRate ?? 0)}%</span> · Snooze/Dismiss:{' '}
                <span className="font-mono text-[var(--text)]">{String((analytics.nudgesSummary as { snoozedOrDismissed?: number } | undefined)?.snoozedOrDismissed ?? 0)}</span>
              </p>
            </div>
          </div>
        </section>
      )}

      {tab === 'content' && (
        <AdminGuideContentQueue
          onNotice={flash}
          onError={(m) => {
            setStatusMsg('');
            setErrMsg(m);
          }}
        />
      )}

      {tab === 'knowledge' && (
        <AdminGuideKnowledgePanel
          onNotice={flash}
          onError={(m) => {
            setStatusMsg('');
            setErrMsg(m);
          }}
        />
      )}

      {tab === 'memory_video' && <AdminMemoryVideoPanel subjects={subjects} />}

      {tab === 'feedback' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--text)]">Quality Review Queue ({feedbackItems.length})</h2>
          {feedbackItems.length === 0 ? (
            <p className="text-xs text-[var(--text-2)]">No student quality feedback submitted yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {feedbackItems.map((item) => (
                <li key={String(item.id)} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text)]">
                      Rating: {String(item.rating)} · Status: {String(item.status)}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/admin/guide/feedback', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ id: item.id, status: item.status === 'resolved' ? 'open' : 'resolved' }),
                        });
                        void loadFeedback();
                      }}
                      className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-semibold text-[var(--accent-text)]"
                    >
                      {item.status === 'resolved' ? 'Reopen' : 'Mark resolved'}
                    </button>
                  </div>
                  {Boolean(item.reason) && <p className="text-[var(--text)]">Reason: {String(item.reason)}</p>}
                  {Boolean(item.assistant_excerpt) && <p className="text-[var(--text-2)]">Response snippet: &ldquo;{String(item.assistant_excerpt)}&rdquo;</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
