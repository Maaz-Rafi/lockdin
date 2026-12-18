'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Plus, Search, Trash2, Video, XCircle } from 'lucide-react';
import { useAdminSemester } from './AdminSemesterContext';

interface SubjectOption {
  id: string;
  name: string;
  code: string;
  semester_id?: string | null;
}

interface MemoryAidRow {
  id: string;
  subject_id: string;
  title: string;
  aid_type: string;
  mnemonic: string;
  explanation: string;
  formula_cue: string;
  status: 'draft' | 'approved' | 'rejected';
  subjects?: { name?: string; code?: string; semester_id?: string | null } | null;
}

interface VideoRow {
  id: string;
  subject_id: string;
  title: string;
  youtube_url: string;
  channel_title: string;
  duration_label: string;
  why_it_helps: string;
  source_kind: string;
  status: 'draft' | 'approved' | 'rejected';
  subjects?: { name?: string; code?: string; semester_id?: string | null } | null;
}

export function AdminMemoryVideoPanel({ subjects }: { subjects: SubjectOption[] }) {
  const { matchesSubject } = useAdminSemester();
  const [subTab, setSubTab] = useState<'memory' | 'videos'>('memory');
  const [memoryItems, setMemoryItems] = useState<MemoryAidRow[]>([]);
  const [videoItems, setVideoItems] = useState<VideoRow[]>([]);
  const [youtubeApi, setYoutubeApi] = useState<{ configured: boolean; message: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const filteredSubjects = subjects.filter((s) => matchesSubject(s.id));
  const [subjectId, setSubjectId] = useState('');

  const [memForm, setMemForm] = useState({
    title: '',
    aid_type: 'mnemonic',
    mnemonic: '',
    explanation: '',
    formula_cue: '',
    status: 'approved',
  });

  const [vidForm, setVidForm] = useState({
    title: '',
    youtube_url: '',
    channel_title: '',
    duration_label: '',
    why_it_helps: '',
    status: 'approved',
  });

  const [ytQuery, setYtQuery] = useState('');
  const [ytCandidates, setYtCandidates] = useState<
    Array<{ videoId: string; title: string; channelTitle: string; youtubeUrl: string; description: string }>
  >([]);

  const loadAll = useCallback(async () => {
    const [mRes, vRes] = await Promise.all([
      fetch('/api/admin/guide/memory-lab', { cache: 'no-store' }),
      fetch('/api/admin/guide/videos', { cache: 'no-store' }),
    ]);
    const [mData, vData] = await Promise.all([mRes.json().catch(() => null), vRes.json().catch(() => null)]);
    if (mData?.items) setMemoryItems(mData.items);
    if (vData?.items) setVideoItems(vData.items);
    if (vData?.youtubeApi) setYoutubeApi(vData.youtubeApi);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!subjectId && filteredSubjects[0]?.id) {
      setSubjectId(filteredSubjects[0].id);
    }
  }, [filteredSubjects, subjectId]);

  const flash = (msg: string) => {
    setErrMsg('');
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3500);
  };

  const createMemoryAid = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    const res = await fetch('/api/admin/guide/memory-lab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...memForm, subject_id: subjectId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Could not add memory aid.');
      return;
    }
    setMemForm({ title: '', aid_type: 'mnemonic', mnemonic: '', explanation: '', formula_cue: '', status: 'approved' });
    flash('Saved memory hook.');
    loadAll();
  };

  const updateMemoryStatus = async (id: string, status: 'approved' | 'rejected') => {
    const res = await fetch('/api/admin/guide/memory-lab', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      flash(`Updated status to ${status}.`);
      loadAll();
    }
  };

  const deleteMemoryAid = async (id: string) => {
    const res = await fetch(`/api/admin/guide/memory-lab?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      flash('Deleted memory hook.');
      loadAll();
    }
  };

  const createVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    const res = await fetch('/api/admin/guide/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...vidForm, subject_id: subjectId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Could not save video.');
      return;
    }
    setVidForm({ title: '', youtube_url: '', channel_title: '', duration_label: '', why_it_helps: '', status: 'approved' });
    flash('Saved curated video.');
    loadAll();
  };

  const searchYouTube = async () => {
    if (ytQuery.trim().length < 3) return;
    setErrMsg('');
    const res = await fetch('/api/admin/guide/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'youtube_search', query: ytQuery }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'YouTube search failed.');
      return;
    }
    if (!json.available) {
      setErrMsg(json.reason || 'YouTube API key not configured.');
    }
    setYtCandidates(json.candidates ?? []);
  };

  const saveCandidateAsDraft = async (cand: (typeof ytCandidates)[number]) => {
    const res = await fetch('/api/admin/guide/videos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject_id: subjectId,
        title: cand.title,
        youtube_url: cand.youtubeUrl,
        channel_title: cand.channelTitle,
        why_it_helps: cand.description,
        source_kind: 'youtube_api',
        status: 'draft',
      }),
    });
    if (res.ok) {
      flash('Saved draft candidate to review queue.');
      loadAll();
    }
  };

  const updateVideoStatus = async (id: string, status: 'approved' | 'rejected') => {
    const res = await fetch('/api/admin/guide/videos', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      flash(`Video marked ${status}.`);
      loadAll();
    }
  };

  const deleteVideo = async (id: string) => {
    const res = await fetch(`/api/admin/guide/videos?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      flash('Deleted video recommendation.');
      loadAll();
    }
  };

  const visibleMemory = memoryItems.filter((i) => matchesSubject(i.subject_id));
  const visibleVideos = videoItems.filter((i) => matchesSubject(i.subject_id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            onClick={() => setSubTab('memory')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
              subTab === 'memory' ? 'bg-[var(--card)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)]'
            }`}
          >
            Memory Lab ({visibleMemory.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('videos')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
              subTab === 'videos' ? 'bg-[var(--card)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)]'
            }`}
          >
            Watch It Instead ({visibleVideos.length})
          </button>
        </div>

        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
        >
          {filteredSubjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.code} — {s.name}
            </option>
          ))}
        </select>
      </div>

      {statusMsg && <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text)]">{statusMsg}</div>}
      {errMsg && <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger-text)]">{errMsg}</div>}

      {subTab === 'memory' ? (
        <>
          <form onSubmit={createMemoryAid} className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Topic / hook title"
              value={memForm.title}
              onChange={(e) => setMemForm({ ...memForm, title: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <select
              value={memForm.aid_type}
              onChange={(e) => setMemForm({ ...memForm, aid_type: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            >
              <option value="mnemonic">Mnemonic</option>
              <option value="acronym">Acronym</option>
              <option value="story">Story anchor</option>
              <option value="visual_anchor">Visual anchor</option>
              <option value="contrast_table">Contrast table</option>
            </select>
            <input
              type="text"
              required
              placeholder="Catchy mnemonic / memory hook"
              value={memForm.mnemonic}
              onChange={(e) => setMemForm({ ...memForm, mnemonic: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Explanation (how it maps back to exam question)"
              value={memForm.explanation}
              onChange={(e) => setMemForm({ ...memForm, explanation: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Formula cue (optional)"
              value={memForm.formula_cue}
              onChange={(e) => setMemForm({ ...memForm, formula_cue: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--amber)] px-4 py-2 text-sm font-semibold text-[var(--text-on-amber)]"
            >
              <Plus className="h-4 w-4" /> Add Approved Memory Hook
            </button>
          </form>

          <div className="space-y-2.5">
            {visibleMemory.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--blue-on-surface)]">
                    {item.subjects?.code} · {item.aid_type} · <strong>{item.status}</strong>
                  </div>
                  <div className="font-semibold text-[var(--text)]">{item.title}</div>
                  <div className="text-sm text-[var(--text-muted)]">{item.mnemonic}</div>
                </div>
                <div className="flex items-center gap-2">
                  {item.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => updateMemoryStatus(item.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  {item.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => updateMemoryStatus(item.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteMemoryAid(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="rounded-lg p-1.5 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          {youtubeApi && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
              <strong className="text-[var(--text)]">YouTube Search Status:</strong> {youtubeApi.message}
            </div>
          )}

          <div className="flex gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <input
              type="text"
              value={ytQuery}
              onChange={(e) => setYtQuery(e.target.value)}
              placeholder="Optional: search YouTube via YOUTUBE_DATA_API_KEY (saves as draft for approval)"
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <button
              type="button"
              onClick={searchYouTube}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)]"
            >
              <Search className="h-4 w-4" /> Search
            </button>
          </div>

          {ytCandidates.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              {ytCandidates.map((c) => (
                <div key={c.videoId} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--card)] p-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--text)]">{c.title}</div>
                    <div className="text-xs text-[var(--text-muted)]">{c.channelTitle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => saveCandidateAsDraft(c)}
                    className="shrink-0 rounded-lg bg-[var(--amber)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-amber)]"
                  >
                    Queue Draft
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={createVideo} className="grid gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Video title"
              value={vidForm.title}
              onChange={(e) => setVidForm({ ...vidForm, title: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <input
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=..."
              value={vidForm.youtube_url}
              onChange={(e) => setVidForm({ ...vidForm, youtube_url: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Channel (optional)"
              value={vidForm.channel_title}
              onChange={(e) => setVidForm({ ...vidForm, channel_title: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Duration e.g. 12m (optional)"
              value={vidForm.duration_label}
              onChange={(e) => setVidForm({ ...vidForm, duration_label: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Why it helps for TAPMI exams"
              value={vidForm.why_it_helps}
              onChange={(e) => setVidForm({ ...vidForm, why_it_helps: e.target.value })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] sm:col-span-2"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--amber)] px-4 py-2 text-sm font-semibold text-[var(--text-on-amber)] sm:col-span-2"
            >
              <Video className="h-4 w-4" /> Add Curated Video
            </button>
          </form>

          <div className="space-y-2.5">
            {visibleVideos.map((vid) => (
              <div
                key={vid.id}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--blue-on-surface)]">
                    {vid.subjects?.code} · {vid.source_kind} · <strong>{vid.status}</strong>
                  </div>
                  <div className="font-semibold text-[var(--text)]">{vid.title}</div>
                  <a href={vid.youtube_url} target="_blank" rel="noreferrer" className="text-xs underline text-[var(--text-muted)]">
                    {vid.youtube_url}
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  {vid.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => updateVideoStatus(vid.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  {vid.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => updateVideoStatus(vid.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)]"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteVideo(vid.id)}
                    aria-label={`Delete ${vid.title}`}
                    className="rounded-lg p-1.5 text-[var(--danger-text)] hover:bg-[var(--danger-soft)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
