'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { requestStudy } from '@/lib/learning/study-client';
import { revisionChapter } from '@/lib/learning/study-intent.mjs';
import type { PackDraft, PackInput, PackResult, StudyPack } from '@/lib/learning/study-pack-types';
import type { StudyCitation } from '@/types';

type PackReply = {
  draft?: PackDraft;
  pack?: StudyPack;
  subjects?: { id: string; name: string }[];
};
type StepReply = { done?: boolean; key: string; result: PackResult };

export function useStudyPack() {
  const [pack, setPack] = useState<StudyPack | null>(null);
  const [draft, setDraft] = useState<PackDraft>();
  const [input, setInput] = useState<PackInput>();
  const [subjects, setSubjects] = useState<PackReply['subjects']>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('');
    try {
      await work(controller.signal);
    } catch (error) {
      setStatus(controller.signal.aborted ? 'Paused. Completed chapters are saved.'
        : error instanceof Error ? error.message : 'Study pack could not be loaded.');
    } finally {
      request.current = null;
      setBusy(false);
    }
  }

  async function load(signal: AbortSignal, id?: string) {
    const response = await fetch('/api/study-companion/packs' + (id ? `?id=${encodeURIComponent(id)}` : ''), { signal, cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) {
      setPack(null);
      throw new Error(data.error || 'Study pack could not be loaded.');
    }
    return data.pack as StudyPack | null;
  }

  async function generate(current: StudyPack, signal: AbortSignal) {
    for (const chapter of current.chapters) {
      for (const [index] of chapter.parts.entries()) {
        const expected = `${chapter.id}:${index + 1}`;
        if (current.results[expected]) continue;
        signal.throwIfAborted();
        const reply = await requestStudy<StepReply>('packs', { action: 'step', id: current.id, expected }, signal,
          progress => setStatus(`Chapter ${chapter.number} · ${progress}`));
        if (reply.done) {
          setPack(await load(signal, current.id));
          setStatus('');
          return;
        }
        current = { ...current, results: { ...current.results, [reply.key]: reply.result } };
        setPack(current);
      }
    }
    setStatus('');
  }

  function prepare(next: PackInput, start = false) {
    if (request.current) return;
    setShow(true);
    setInput(next);
    setDraft(undefined);
    setSubjects(undefined);
    setPack(null);
    return run(async signal => {
      const reply = await requestStudy<PackReply>('packs', { action: 'prepare', ...next, start }, signal, setStatus);
      setSubjects(reply.subjects);
      setDraft(reply.draft);
      if (reply.pack) {
        setPack(reply.pack);
        await generate(reply.pack, signal);
      }
    });
  }

  function open(resume = false) {
    if (request.current) return;
    setShow(true);
    setInput(undefined);
    setDraft(undefined);
    setSubjects(undefined);
    return run(async signal => {
      const current = await load(signal, resume ? pack?.id : undefined);
      setPack(current);
      if (!current) setStatus('No saved study pack yet.');
      if (current && resume) await generate(current, signal);
    });
  }

  function revise(question: string, revisionId: string) {
    if (!pack || request.current) return false;
    const chapter = revisionChapter(question, pack.chapters);
    if (!chapter) return false;
    const id = pack.id;
    setShow(true);
    void run(async signal => {
      const reply = await requestStudy<StepReply>('packs', { action: 'step', id, revision: question, revisionId, chapterId: chapter.id }, signal, setStatus);
      if (reply.done) throw new Error('This chapter has no readable notes to revise.');
      setPack(await load(signal, id));
      setStatus(`Chapter ${chapter.number} revised.`);
    });
    return true;
  }

  function expand(chapterId: string, part: number) {
    if (!pack || request.current) return;
    const id = pack.id;
    const before = pack.results[`${chapterId}:${part}`]?.words ?? 0;
    return run(async signal => {
      const reply = await requestStudy<StepReply>('packs', {
        action: 'step', id, chapterId, part, expand: true, revisionId: crypto.randomUUID(),
        revision: 'Expand these notes toward the original word target. Keep the useful points and add distinct, source-supported detail.',
      }, signal, setStatus);
      setPack(await load(signal, id));
      setStatus(reply.result.words > before ? 'Notes expanded.' : 'The original notes are saved. The expansion did not add more detail.');
    });
  }

  return { pack, draft, input, subjects, status, busy, show, prepare, open, revise, expand, stop: () => request.current?.abort() };
}

export function StudyPackPanel({ state, renderNotes }: {
  state: ReturnType<typeof useStudyPack>;
  renderNotes: (text: string, citations: StudyCitation[]) => ReactNode;
}) {
  if (!state.show) return null;
  const { pack, draft, input, subjects, status, busy } = state;
  const chapters = pack?.chapters ?? draft?.chapters ?? [];
  const readable = chapters.filter(chapter => chapter.parts.length);
  const ready = readable.filter(chapter => chapter.parts.every((_, index) => pack?.results[`${chapter.id}:${index + 1}`])).length;
  const button = 'rounded-md border border-[var(--line-strong)] px-3 py-2 text-sm disabled:opacity-50 hover:border-[var(--accent)]';
  return (
    <section className="my-3 min-w-0 space-y-3 rounded-xl border border-[var(--line)] p-3" aria-label="Study pack">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{pack?.subject ?? draft?.subject ?? 'Study pack'}</h2>
        {pack && <p className="text-xs text-[var(--text-2)]">{ready} of {readable.length} readable chapters ready</p>}
      </div>
      {subjects && input && (
        <div className="flex flex-wrap gap-2">
          <p className="w-full text-sm">Choose a subject for this pack.</p>
          {subjects.map(subject => <button className={button} key={subject.id} onClick={() => void state.prepare({ ...input, subjectId: subject.id })}>{subject.name}</button>)}
          {!subjects.length && <p className="text-sm">No eligible course files are available.</p>}
        </div>
      )}
      {chapters.map((chapter, index) => (
        <details key={chapter.id} open={index === 0} className="min-w-0 rounded-md border border-[var(--line)] px-3 py-2">
          <summary className="cursor-pointer break-words text-sm font-medium">Chapter {chapter.number} · {chapter.title} · {chapter.words ? `${chapter.words.toLocaleString()} words` : 'No readable sources'}</summary>
          <ul className="my-2 space-y-1 text-xs text-[var(--text-2)]">
            {chapter.files.map(file => <li key={file.id} className="break-words">{file.title} · {file.indexedPages ? `${file.indexedPages}${file.pages ? ` of ${file.pages}` : ''} indexed pages` : 'No readable index'}</li>)}
            {!chapter.files.length && <li>No selected course file for this chapter.</li>}
          </ul>
          {chapter.parts.map((_, index) => {
            const result = pack?.results[`${chapter.id}:${index + 1}`];
            return result && <div key={index} className="my-2 min-w-0">
              {chapter.parts.length > 1 && <h3 className="text-sm font-semibold">Part {index + 1}</h3>}
              {result.words > 0 && <p className="text-xs text-[var(--text-2)]">{result.words.toLocaleString()} words generated · target {chapter.parts[index].toLocaleString()}</p>}
              {result.text ? renderNotes(result.text, result.citations) : <p className="text-sm">No readable material for this part.</p>}
              {result.coverage.map((gap, i) => <p key={i} className="mt-1 text-xs text-[var(--text-2)]">{gap}</p>)}
              {result.words > 0 && chapter.parts[index] >= 20 && result.words < chapter.parts[index] && (
                <button className={`${button} mt-2`} disabled={busy} onClick={() => void state.expand(chapter.id, index + 1)}>
                  {chapter.parts.length > 1 ? 'Expand this part' : 'Expand chapter'}
                </button>
              )}
            </div>;
          })}
        </details>
      ))}
      {status && <p role="status" className="text-sm text-[var(--text-2)]">{status}</p>}
      <div className="flex flex-wrap gap-2">
        {busy && <button className={button} onClick={state.stop}>Stop</button>}
        {!busy && draft && input && draft.requiresScope && <>
          <button className={button} onClick={() => void state.prepare({ ...input, scope: 'selected' })}>Use selected files</button>
          <button className={button} onClick={() => void state.prepare({ ...input, scope: 'subject' })}>Include eligible files in this subject</button>
        </>}
        {!busy && draft && input && !draft.requiresScope && readable.length > 0 && (
          draft.requiresSplit
            ? <button className={button} onClick={() => void state.prepare({ ...input, split: true })}>Split chapters into parts of up to 1,000 words</button>
            : <button className={button} onClick={() => void state.prepare(input, true)}>Generate study pack</button>
        )}
        {!busy && !draft && !subjects && !pack && input && <button className={button} onClick={() => void state.prepare(input)}>Retry pack setup</button>}
        {!busy && pack && ready < readable.length && <button className={button} onClick={() => void state.open(true)}>Resume generation</button>}
      </div>
    </section>
  );
}
