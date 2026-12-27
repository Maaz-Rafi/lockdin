'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, LoaderCircle, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { MAX_BEATS, MOODS } from '@/lib/tutor/lesson.mjs';
import type { Beat, Lesson, Question, TutorSession } from '@/lib/tutor/types';
import { Player } from '../Player';
import tutorStyles from '../tutor.module.css';
import { unlockVoice } from '../useVoice';
import { newQuestion, newWritten, QuestionFields, WrittenFields } from './QuestionFields';
import { ShowEditor } from './ShowEditor';
import { adminTutor, box, button, field, FILE_NAMES, primary, problem, rupees, type AdminTopic, type ChapterDetail } from './api';

export function ChapterEditor({ unitId, fontClass, onBack }: { unitId: string; fontClass: string; onBack: () => void }) {
  const [data, setData] = useState<ChapterDetail | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; lesson: Lesson } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<TutorSession | null>(null);
  const [confirm, setConfirm] = useState<'rewrite' | 'chapter' | null>(null);

  const show = useCallback((topic?: AdminTopic) => {
    setPicked(topic?.id ?? null);
    setDraft(topic?.lesson ? { title: topic.title, lesson: topic.lesson } : null);
    setDirty(false);
    setConfirm(null);
  }, []);
  useEffect(() => {
    let active = true;
    adminTutor<ChapterDetail>(unitId)
      .then((next) => {
        if (!active) return;
        setData(next);
        show(next.topics[0]);
      })
      .catch((reason) => active && setError(problem(reason)));
    return () => { active = false; };
  }, [show, unitId]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const run = async (name: string, job: () => Promise<string>) => {
    setBusy(name);
    setError('');
    setNotice('');
    try {
      setNotice(await job());
    } catch (reason) {
      setError(problem(reason));
    } finally {
      setBusy('');
    }
  };
  const refresh = async (topicId = picked) => {
    const next = await adminTutor<ChapterDetail>(unitId);
    setData(next);
    show(next.topics.find((topic) => topic.id === topicId) ?? next.topics[0]);
  };
  const saveDraft = async () => {
    if (draft && dirty) await adminTutor(unitId, { action: 'edit', topicId: picked, title: draft.title, lesson: draft.lesson });
  };
  /** The voice is recorded first, so the list takes over from here and shows how far it is. */
  const goLive = async (action: 'publish' | 'record') => {
    await saveDraft();
    const { recording } = await adminTutor<{ recording: boolean }>(unitId, { action });
    if (recording) {
      onBack();
      return '';
    }
    await refresh();
    return 'Published with captions only, because no voice is set up yet. Students can start this chapter now.';
  };
  /** The rewrite runs on the server. Leaving this page does not stop it. */
  const waitForRewrite = async () => {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      const now = await adminTutor<ChapterDetail>(unitId).catch(() => null);
      if (!now || now.status === 'running') continue;
      if (now.error) throw new Error(now.error);
      setData(now);
      show(now.topics.find((topic) => topic.id === picked) ?? now.topics[0]);
      return 'Rewritten.';
    }
  };
  const change = (lesson: Partial<Lesson>, title?: string) => {
    setDraft((before) => before && { title: title ?? before.title, lesson: { ...before.lesson, ...lesson } });
    setDirty(true);
  };
  const setBeat = (n: number, patch: Partial<Beat>) => change({ beats: draft!.lesson.beats.map((beat, i) => (i === n ? { ...beat, ...patch } : beat)) });
  const setWarm = (n: number, patch: Partial<Question>) => change({ warm: (draft!.lesson.warm ?? []).map((item, i) => (i === n ? { ...item, ...patch } : item)) });
  const setQuiz = (n: number, patch: Partial<Question>) => change({ quiz: draft!.lesson.quiz.map((item, i) => (i === n ? { ...item, ...patch } : item)) });
  /** Circles point at a line by its number, so they follow the line when lines move. */
  const reorder = (order: number[]) => change({
    beats: order.map((from, now) => {
      if (from < 0) return { say: '', mood: 'talking' };
      const { point, ...beat } = draft!.lesson.beats[from];
      const target = point ? order.indexOf(point.beat) : -1;
      return target >= 0 && target < now ? { ...beat, point: { ...point!, beat: target } } : beat;
    }),
  });

  if (preview)
    return (
      <div className={`${tutorStyles.root} ${fontClass}`} style={{ zIndex: 60 }}>
        <Player session={preview} resumed={false} preview onExit={() => setPreview(null)} />
      </div>
    );

  const order = draft?.lesson.beats.map((_, i) => i) ?? [];
  const current = data?.topics.find((topic) => topic.id === picked);
  const taught = (topic: AdminTopic) => {
    const known = topic.points.filter((point) => point.taught !== null).length;
    return known ? `${topic.points.filter((point) => point.taught).length} of ${topic.points.length} points taught` : `${topic.points.length} points`;
  };
  const points = data?.topics.flatMap((topic) => topic.points) ?? [];
  const missing = data?.topics.filter((topic) => topic.points.some((point) => point.taught === false)) ?? [];
  const topicDoubts = data?.doubts.filter((doubt) => doubt.topic_id === picked) ?? [];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4 p-4 md:p-6">
      <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('back', async () => { await saveDraft(); onBack(); return ''; })}><ArrowLeft size={16} aria-hidden="true" /> All chapters</button>
      {!data && !error && <p className="flex items-center gap-2 text-sm"><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Loading the chapter…</p>}
      {data && (
        <header className={`${box} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h1 className="text-xl font-bold">{data.name}</h1>
            <p className="text-sm text-[var(--text-2)]">
              {data.live ? 'Live for students.' : data.everLive ? 'New version, not live yet. Students still see the old one.' : 'Not live yet.'}{' '}
              Writing cost {rupees(data.writeInr)}, voice {data.voiceChars.toLocaleString('en-IN')} characters (₹0 on Google, or about {rupees(data.voiceInr)} on DeepInfra), once for everybody.
              {data.sources?.length ? ` Made from ${[...new Set(data.sources.map((source) => FILE_NAMES[source.letter] ?? source.title))].join(', ')}.` : ''}
            </p>
          </div>
          {points.length > 0 && (
            <p className="w-full text-sm">
              <b>{points.filter((point) => point.taught !== false).length} of {points.length} points</b> from your files and syllabus are taught, in {data.topics.length} topics.
              {missing.length > 0 && ` Still missing something: ${missing.map((topic) => topic.title).join(', ')}. Open the topic and press Rewrite with AI, or add a line yourself.`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {data.live && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('record', () => goLive('record'))}>Record the voice again</button>}
            {data.live && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('hide', async () => { await saveDraft(); await adminTutor(unitId, { action: 'hide' }); await refresh(); return 'Hidden. Students can no longer start this chapter.'; })}>Hide from students</button>}
            <button type="button" className={button} disabled={Boolean(busy)} onClick={() => setConfirm(confirm === 'chapter' ? null : 'chapter')}><RefreshCw size={16} aria-hidden="true" /> Write whole chapter again</button>
            {!data.live && <button type="button" className={primary} disabled={Boolean(busy)} onClick={() => void run('publish', () => goLive('publish'))}>{busy === 'publish' ? 'Publishing…' : 'Publish for students'}</button>}
          </div>
          {confirm === 'chapter' && (
            <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--on-accent-soft)]">
              <p className="flex-1 basis-60">This writes a new version with at most 7 topics. It costs roughly ₹5 to ₹15 and takes about 5 to 15 minutes. {data.live ? 'The live one stays up until you publish the new one.' : 'Your edits to this version will be left behind.'}</p>
              <button type="button" className={primary} onClick={() => void run('again', async () => { await adminTutor(unitId, { action: 'write' }); onBack(); return ''; })}>Yes, write it again</button>
            </div>
          )}
        </header>
      )}
      <div aria-live="polite">
        {error && <p role="alert" className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">{error}</p>}
        {notice && <p className="rounded-lg bg-[var(--success-soft)] p-3 text-sm text-[var(--success-text)]">{notice}</p>}
      </div>
      {data && (
        <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
          <nav aria-label="Topics" className={`${box} h-fit space-y-1 !p-2`}>
            {data.topics.map((topic) => (
              <button key={topic.id} type="button" disabled={Boolean(busy)} aria-current={topic.id === picked || undefined}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${topic.id === picked ? 'bg-[var(--accent-soft)] font-semibold text-[var(--on-accent-soft)]' : 'hover:bg-[var(--surface-3)]'}`}
                onClick={() => void run('switch', async () => { await saveDraft(); await refresh(topic.id); return ''; })}>
                {topic.position}. {topic.title}{topic.edited_at ? ' (edited)' : ''}{!topic.lesson ? ' (not written)' : ''}
              </button>
            ))}
          </nav>
          {draft && picked && (
            <div className="min-w-0 space-y-4">
              <section className={`${box} sticky top-16 z-10 flex flex-wrap items-end gap-2`}>
                <label className="grid flex-1 basis-56 gap-1 text-sm text-[var(--text-2)]">Topic name
                  <input className={`${field} text-[var(--text)]`} value={draft.title} onChange={(event) => change({}, event.target.value)} />
                </label>
                <button type="button" className={button} disabled={Boolean(busy)} onClick={() => {
                  unlockVoice();
                  void run('preview', async () => {
                    const { lesson } = dirty
                      ? await adminTutor<{ lesson: Lesson }>(unitId, { action: 'edit', topicId: picked, title: draft.title, lesson: draft.lesson })
                      : draft;
                    setDraft({ ...draft, lesson });
                    setDirty(false);
                    setPreview({ id: 'preview', title: data.name, subject: '', state: { current: picked }, doubts: {}, topics: [{ id: picked, title: draft.title, chapterId: unitId, chapter: data.name, lesson, voice: data.topics.find((topic) => topic.id === picked)?.voice ?? undefined }] });
                    return '';
                  });
                }}><Play size={16} aria-hidden="true" /> {dirty ? 'Save and watch' : 'Watch'}</button>
                <button type="button" className={button} disabled={Boolean(busy)} onClick={() => setConfirm(confirm === 'rewrite' ? null : 'rewrite')}><RefreshCw size={16} aria-hidden="true" /> {busy === 'rewrite' ? 'Rewriting…' : 'Rewrite with AI'}</button>
                <button type="button" className={primary} disabled={Boolean(busy) || !dirty} onClick={() => void run('save', async () => { await saveDraft(); await refresh(); return 'Saved.'; })}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button>
                {confirm === 'rewrite' && (
                  <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--on-accent-soft)]">
                    <p className="flex-1 basis-60">The AI writes this one topic again and replaces what is here. It takes 2 to 5 minutes and costs about ₹1 to ₹3.{data.live ? ' Students see the new one as soon as it is done.' : ''}</p>
                    <button type="button" className={primary} onClick={() => { setConfirm(null); void run('rewrite', async () => { await adminTutor(unitId, { action: 'rewrite', topicId: picked }); return waitForRewrite(); }); }}>Yes, rewrite it</button>
                  </div>
                )}
              </section>

              {current && current.points.length > 0 && (
                <details className={`${box} text-sm`}>
                  <summary className="cursor-pointer font-semibold">What this topic covers ({taught(current)})</summary>
                  <ul className="mt-2 space-y-1">
                    {current.points.map((point, i) => (
                      <li key={i} className="flex gap-2">
                        <span aria-hidden="true">{point.taught === false ? '✗' : point.taught ? '✓' : '•'}</span>
                        <span className={point.taught === false ? 'text-[var(--danger-text)]' : ''}>
                          {point.text}
                          {point.parts.length > 0 && <span className="text-[var(--text-2)]">: {point.parts.join(' · ')}</span>}
                          <span className="text-[var(--text-2)]">{point.syllabus ? ' · in the syllabus' : ''}{point.web ? (point.parts.length ? ' · partly not in your files' : ' · not in your files') : ''}{point.taught === false ? ' · not taught yet' : ''}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {Boolean(draft.lesson.sources?.length) && (
                    <p className="mt-3">Web pages used: {draft.lesson.sources!.map((source, i) => <span key={source.url}>{i > 0 && ', '}<a className="underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a></span>)}</p>
                  )}
                </details>
              )}

              <section className={`${box} space-y-4`}>
                <h2 className="font-semibold">Guess first, before the lesson</h2>
                {(draft.lesson.warm ?? []).map((item, n) => (
                  <QuestionFields key={n} name={`warm-${n}`} title={`Guess ${n + 1}`} item={item} onChange={(patch) => setWarm(n, patch)}
                    onRemove={() => change({ warm: draft.lesson.warm!.filter((_, i) => i !== n) })} />
                ))}
                {(draft.lesson.warm?.length ?? 0) < 3 && <button type="button" className={button} onClick={() => change({ warm: [...(draft.lesson.warm ?? []), newQuestion()] })}><Plus size={16} aria-hidden="true" /> Add a guess</button>}
              </section>

              <ol className="space-y-3">
                {draft.lesson.beats.map((beat, n) => (
                  <li key={n} className={`${box} grid gap-3 lg:grid-cols-2`}>
                    <div className="grid content-start gap-2">
                      <label className="grid gap-1 text-sm text-[var(--text-2)]">{n + 1}. Lockie says
                        <textarea className={`${field} text-[var(--text)]`} rows={4} maxLength={340} value={beat.say} onChange={(event) => setBeat(n, { say: event.target.value })} />
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <select aria-label="Lockie's face" className={`${field} max-w-32`} value={beat.mood} onChange={(event) => setBeat(n, { mood: event.target.value })}>{MOODS.map((mood) => <option key={mood}>{mood}</option>)}</select>
                        <button type="button" className={button} disabled={!n} aria-label={`Move line ${n + 1} up`} onClick={() => reorder(order.map((v) => (v === n ? n - 1 : v === n - 1 ? n : v)))}><ArrowUp size={16} aria-hidden="true" /></button>
                        <button type="button" className={button} disabled={n === order.length - 1} aria-label={`Move line ${n + 1} down`} onClick={() => reorder(order.map((v) => (v === n ? n + 1 : v === n + 1 ? n : v)))}><ArrowDown size={16} aria-hidden="true" /></button>
                        <button type="button" className={button} disabled={order.length <= 3} aria-label={`Delete line ${n + 1}`} onClick={() => reorder(order.filter((v) => v !== n))}><Trash2 size={16} aria-hidden="true" /></button>
                        <button type="button" className={button} disabled={order.length >= MAX_BEATS} aria-label={`Add a line after ${n + 1}`} onClick={() => reorder([...order.slice(0, n + 1), -1, ...order.slice(n + 1)])}><Plus size={16} aria-hidden="true" /></button>
                      </div>
                      {beat.point && <p className="text-sm text-[var(--text-2)]">Also {beat.point.style === 'circle' ? 'circles' : 'underlines'} line {beat.point.beat + 1}. <button type="button" className="underline" onClick={() => setBeat(n, { point: undefined })}>Remove</button></p>}
                    </div>
                    {/* The check comes last on phones and spans both columns on a computer. */}
                    <div className="order-last lg:col-span-2">
                      {beat.check
                        ? <QuestionFields name={`check-${n}`} title="Quick check after this line" item={beat.check} onChange={(patch) => setBeat(n, { check: { ...beat.check!, ...patch } })} onRemove={() => setBeat(n, { check: undefined })} />
                        : <button type="button" className="text-sm underline" onClick={() => setBeat(n, { check: newQuestion() })}>Ask a quick question after this line</button>}
                    </div>
                    <ShowEditor
                      show={beat.show}
                      onChange={(next) => setBeat(n, { show: next })}
                      redrawing={busy === `draw${n}`}
                      onRedraw={() => void run(`draw${n}`, async () => { await saveDraft(); await adminTutor(unitId, { action: 'redraw', topicId: picked, beat: n }); await refresh(); return 'New picture ready.'; })}
                    />
                  </li>
                ))}
              </ol>

              <section className={`${box} space-y-4`}>
                <h2 className="font-semibold">Quiz after this topic</h2>
                {draft.lesson.quiz.map((item, n) => (
                  <QuestionFields key={n} name={`right-${n}`} title={`Question ${n + 1}`} item={item} onChange={(patch) => setQuiz(n, patch)}
                    onRemove={draft.lesson.quiz.length > 1 ? () => change({ quiz: draft.lesson.quiz.filter((_, i) => i !== n) }) : undefined} />
                ))}
                {draft.lesson.quiz.length < 5 && <button type="button" className={button} onClick={() => change({ quiz: [...draft.lesson.quiz, newQuestion()] })}><Plus size={16} aria-hidden="true" /> Add a question</button>}
              </section>

              <section className={`${box} space-y-4`}>
                <h2 className="font-semibold">Written question</h2>
                <p className="text-sm text-[var(--text-2)]">Students answer this in their own words and get marks and feedback.</p>
                {(draft.lesson.write ?? []).map((item, n) => (
                  <WrittenFields key={n} item={item}
                    onChange={(patch) => change({ write: draft.lesson.write!.map((old, i) => (i === n ? { ...old, ...patch } : old)) })}
                    onRemove={() => change({ write: draft.lesson.write!.filter((_, i) => i !== n) })} />
                ))}
                {!draft.lesson.write?.length && <button type="button" className={button} onClick={() => change({ write: [newWritten()] })}><Plus size={16} aria-hidden="true" /> Add a written question</button>}
              </section>

              {topicDoubts.length > 0 && (
                <section className={`${box} space-y-2`}>
                  <h2 className="font-semibold">Doubts students asked here</h2>
                  <p className="text-sm text-[var(--text-2)]">These answers are reused when somebody asks the same thing. Remove one if it is wrong.</p>
                  {topicDoubts.map((doubt) => (
                    <details key={doubt.id} className="border-t border-[var(--line)] py-2 text-sm">
                      <summary className="cursor-pointer font-medium">{doubt.question} <span className="font-normal text-[var(--text-2)]">(reused {doubt.used} {doubt.used === 1 ? 'time' : 'times'})</span></summary>
                      <p className="my-2">{doubt.answer.beats.map((beat) => beat.say).join(' ')}</p>
                      <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('forget', async () => { await adminTutor(unitId, { action: 'forget', doubtId: doubt.id }); setData((before) => before && { ...before, doubts: before.doubts.filter((item) => item.id !== doubt.id) }); return 'Removed. The next student gets a fresh answer.'; })}>Stop reusing this answer</button>
                    </details>
                  ))}
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
